// What a Claude turn's snapshot hooks attribute to each shell call, end to end through the
// harness: the hooks the `--settings` file names are run for real, by `sh` and `git` in a
// repository the test made, where the CLI would run them; the CLI itself is a fake whose
// stream the test writes. The count an outcome carries is then the harness's own reading
// of the hook log and its own `git diff-tree` between the snapshots.

import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { Chunk, Deferred, Effect, Fiber, Layer, Queue, Schema, Stream } from "effect"
import { makeCliProvider } from "../../src/agent/adapters/cli-provider.js"
import { makeNodeProcess } from "../../src/agent/adapters/process-node.js"
import { Process, type ProcessShape } from "../../src/agent/ports/process.js"
import { claudeSpec } from "../../src/agent/providers/claude/index.js"
import type { ProviderEvent } from "../../src/agent/types/provider-event.js"
import { SessionId, type SessionRequest } from "../../src/agent/types/session.js"

const CLOSE = " close"

const git = (cwd: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8" })

/** A repository with one committed file, `a.txt`, three lines long. */
const repository = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "orkestra-calls-repo-"))
  git(dir, "init", "-q")
  writeFileSync(join(dir, "a.txt"), "one\ntwo\nthree\n")
  git(dir, "add", ".")
  git(dir, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init")
  return dir
}

const req = (cwd: string): SessionRequest => ({
  prompt: "go",
  cwd,
  model: "haiku",
  effort: undefined,
  sessionId: SessionId.make("77777777-7777-4777-8777-777777777777"),
  toolAccess: "write",
  permission: "edit",
  resumeFrom: undefined,
  inherited: false,
  brief: undefined,
  env: {},
})

interface Hooks {
  readonly settings: string
  readonly before: string
  readonly after: string
}

const Settings = Schema.parseJson(
  Schema.Struct({
    hooks: Schema.Record({
      key: Schema.String,
      value: Schema.Array(
        Schema.Struct({ hooks: Schema.Array(Schema.Struct({ command: Schema.String })) }),
      ),
    }),
  }),
)

/** The snapshot hooks the settings file names, read while the spawn's scope holds it. */
const hooksIn = (args: readonly string[]): Hooks => {
  const settings = args[args.indexOf("--settings") + 1] ?? ""
  const { hooks } = Schema.decodeUnknownSync(Settings)(readFileSync(settings, "utf8"))
  // The snapshot hook is the last entry of each: the setup gate's, where there is one, is first.
  const commandOf = (event: string): string => hooks[event]?.at(-1)?.hooks[0]?.command ?? ""
  return { settings, before: commandOf("PreToolUse"), after: commandOf("PostToolUse") }
}

/** `claude` is the fake; `git`, which the harness runs to count, is real. */
const harness = Effect.gen(function* () {
  const lines = yield* Queue.unbounded<string>()
  const exited = yield* Deferred.make<number>()
  const hooks = yield* Deferred.make<Hooks>()
  const proc: ProcessShape = {
    ...makeNodeProcess,
    spawn: (spec) =>
      spec.command !== "claude"
        ? makeNodeProcess.spawn(spec)
        : Effect.as(Deferred.succeed(hooks, hooksIn(spec.args)), {
            pid: 4244,
            lines: Stream.fromQueue(lines).pipe(Stream.takeWhile((l) => l !== CLOSE)),
            exited: Effect.map(Deferred.await(exited), (code) => ({
              code,
              signal: undefined,
              stderr: "",
            })),
            send: () => Effect.void,
            endInput: Effect.void,
          }),
  }
  return { lines, exited, hooks, layer: Layer.succeed(Process, proc) }
})

/** Run one hook as Claude would: its description of the call on stdin, in the checkout. */
const ran = (command: string, cwd: string, call: string, tool = "Bash"): void => {
  const payload = JSON.stringify({ tool_use_id: call, tool_name: tool, tool_input: {} })
  execFileSync("sh", ["-c", command], { cwd, input: payload })
}

const used = (id: string): string =>
  JSON.stringify({
    type: "assistant",
    message: { content: [{ type: "tool_use", id, name: "Bash", input: { command: "x" } }] },
  })
const answered = (id: string): string =>
  JSON.stringify({
    type: "user",
    message: { content: [{ type: "tool_result", tool_use_id: id }] },
    tool_use_result: { stdout: "", stderr: "", interrupted: false },
  })
const RESULT = JSON.stringify({ type: "result", is_error: false, result: "done" })

/** A turn whose hooks `act` runs, and the outcomes the harness filed, once it has ended. */
const turnOf = (cwd: string, act: (hooks: Hooks) => readonly string[]) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const fake = yield* harness
      const provider = yield* makeCliProvider(claudeSpec).pipe(Effect.provide(fake.layer))
      const turn = yield* Effect.fork(Stream.runCollect(provider.run(req(cwd))))
      const hooks = yield* Deferred.await(fake.hooks)
      for (const line of [...act(hooks), RESULT, CLOSE]) yield* Queue.offer(fake.lines, line)
      yield* Deferred.succeed(fake.exited, 0)
      const events: readonly ProviderEvent[] = Chunk.toReadonlyArray(yield* Fiber.join(turn))
      return { hooks, outcomes: events.filter((e) => e._tag === "ToolResult") }
    }),
  )

describe("a claude turn's shell calls", () => {
  it("counts a call that ran alone as numstat between its snapshots, and leaves the repository's store and settings as they were", async () => {
    const cwd = repository()
    const objects = git(cwd, "count-objects", "-v")
    const { hooks, outcomes } = await turnOf(cwd, ({ before, after }) => {
      ran(before, cwd, "toolu_1")
      execFileSync(
        "sh",
        ["-c", "sed -i.bak 's/two/TWO/' a.txt && rm a.txt.bak && printf 'x\\ny\\n' > c.txt"],
        { cwd },
      )
      ran(after, cwd, "toolu_1")
      return [used("toolu_1"), answered("toolu_1")]
    })
    expect(git(cwd, "diff", "--numstat")).toBe("1\t1\ta.txt\n")
    expect(outcomes).toMatchObject([
      { call: "toolu_1", change: { added: 3, removed: 1, files: 2 } },
    ])
    expect(outcomes[0]).not.toHaveProperty("overlapped")
    expect(git(cwd, "count-objects", "-v")).toBe(objects)
    expect(git(cwd, "status", "--short")).toBe(" M a.txt\n?? c.txt\n")
    expect(existsSync(hooks.settings)).toBe(false)
    const dir = /d='([^']+)'/.exec(hooks.before)?.[1] ?? ""
    expect(dir).not.toBe("")
    expect(existsSync(dir)).toBe(false)
  }, 15_000)

  it("gives two overlapping calls no count, and their set's count once", async () => {
    const cwd = repository()
    const { outcomes } = await turnOf(cwd, ({ before, after }) => {
      ran(before, cwd, "toolu_1")
      ran(before, cwd, "toolu_2")
      execFileSync("sh", ["-c", "printf 'four\\n' >> a.txt"], { cwd })
      ran(after, cwd, "toolu_1")
      execFileSync("sh", ["-c", "printf 'b\\n' > b.txt"], { cwd })
      ran(after, cwd, "toolu_2")
      return [used("toolu_1"), used("toolu_2"), answered("toolu_1"), answered("toolu_2")]
    })
    expect(outcomes).toEqual([
      expect.objectContaining({
        call: "toolu_1",
        overlapped: true,
        shared: { added: 2, removed: 0, files: 2 },
      }),
      expect.objectContaining({ call: "toolu_2", overlapped: true }),
    ])
    for (const outcome of outcomes) expect(outcome).not.toHaveProperty("change")
    expect(outcomes[1]).not.toHaveProperty("shared")
  }, 15_000)
})
