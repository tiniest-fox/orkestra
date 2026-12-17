// A new sandbox's seed beside the trak's first turn: the turn starts once the sandbox's
// `create` answers, a call that reads or writes the checkout waits for the clone, and a seed
// that fails stops the trak with the step that failed and git's account.
//
// The sandbox is a scripted runner on this machine's own disk — `create` makes the directory
// and `transfer` runs git here — so the seed is real git. Its first exec is held until the
// test releases it, or swapped for one that fails. The hook a held call runs is the Claude
// provider's own, run here in `sh` against the status file the turn was handed; the cases
// about a turn starting beside the seed hand the engine a provider that says it holds calls,
// as Claude does, while the scripted CLI holds none, as Codex holds none.

import { spawn } from "node:child_process"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { Deferred, Effect, Fiber, Layer, Ref, Schedule } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Process, type ProcessSpec } from "../../src/agent/ports/process.js"
import { Provider } from "../../src/agent/ports/provider.js"
import { claudeSeedHold } from "../../src/agent/providers/claude/argv.js"
import { GitCliLayer } from "../../src/vcs/adapters/git-cli.js"
import { Sandboxes, type SandboxesShape, type SandboxState } from "../../src/vcs/ports/sandboxes.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import type { TrakId } from "../../src/workflow/domain/trak.js"
import { Store } from "../../src/workflow/ports/store.js"
import { composer, composerHangs, composerRuns, onGit } from "../support/flow.js"
import type { AgentLog } from "../support/scripted-agent.js"
import { library } from "../support/library.js"
import { create, expectAwaitingProposal, logged, logTags } from "../support/scenario.js"
import { Events } from "../../src/workflow/domain/event.js"
import { advance } from "../../src/workflow/runtime.js"

const unused = Effect.die("not reached by a start")

/**
 * A runner whose sandbox is a directory on this machine: absent until `create` makes it,
 * running after — or `state` from the start, for a sandbox found already there.
 */
const runnerHere = (state: Ref.Ref<SandboxState>): SandboxesShape => ({
  inUse: Effect.succeed(true),
  holds: () => Effect.succeed(true),
  placeOf: (path) => Effect.succeed({ trak: "t1", path }),
  project: Effect.succeed(undefined),
  create: (_trak, path) =>
    Effect.andThen(
      Effect.sync(() => mkdirSync(path, { recursive: true })),
      Ref.set(state, "running"),
    ),
  status: () => Ref.get(state),
  idOf: () => Effect.succeed(undefined),
  list: unused,
  release: () => unused,
  kill: () => unused,
  expose: () => unused,
  reach: () => unused,
  healthThrough: () => unused,
  transfer: (_trak, op, cwd, path, args) =>
    Effect.try({
      try: () => {
        execFileSync("git", args(path), { cwd, stdio: "pipe" })
      },
      catch: (cause) => new GitFailed({ op, reason: String(cause) }),
    }),
  retried: () => unused,
  place: () => unused,
  write: () => unused,
  collect: () => unused,
  moveOut: () => unused,
  readInside: () => unused,
  stats: () => unused,
  copyHomeBack: () => unused,
  copyHomeIn: () => unused,
  awake: () => Effect.succeed(0),
  lost: () => unused,
  resuming: () => Effect.succeed(false),
  remakeWith: () => unused,
  stopIdleUnder: () => unused,
  waitingBy: () => unused,
  rebuild: () => unused,
  rebuildOf: () => unused,
  leftBehindTo: () => Effect.void,
  asWork: (work) => work,
  shell: () => unused,
})

/** Whether `spec` is a seed's first exec: the seed script, its steps opening on `init`. */
const firstSeedExec = (spec: ProcessSpec): boolean =>
  spec.command === "sh" && spec.args[0] === "-c" && spec.args[3] === "init"

/**
 * What the seed's first exec is made to do: run, wait for a release, fail as a full disk
 * does, or fail so once released and run on the retry.
 */
type SeedExec =
  | { readonly _tag: "Runs" }
  | { readonly _tag: "Held"; readonly release: Deferred.Deferred<void> }
  | { readonly _tag: "Fails" }
  | {
      readonly _tag: "FailsOnceHeld"
      readonly release: Deferred.Deferred<void>
      readonly failed: Ref.Ref<boolean>
    }

/** The real `Process`, with the seed's first exec held or failing as `exec` says. */
const seedProcess = (exec: SeedExec) =>
  Layer.effect(
    Process,
    Effect.map(Process, (real) => ({
      ...real,
      spawn: (spec: ProcessSpec) => {
        if (exec._tag === "Runs" || !firstSeedExec(spec)) return real.spawn(spec)
        if (exec._tag === "Held")
          return Effect.andThen(Deferred.await(exec.release), real.spawn(spec))
        if (exec._tag === "FailsOnceHeld")
          return Effect.flatMap(Ref.getAndSet(exec.failed, true), (failed) =>
            failed
              ? real.spawn(spec)
              : Effect.andThen(Deferred.await(exec.release), real.spawn(failing(spec))),
          )
        return real.spawn(failing(spec))
      },
    })),
  ).pipe(Layer.provide(NodeProcessLayer))

/** `spec` made to fail as a full disk does. */
const failing = (spec: ProcessSpec): ProcessSpec => ({
  ...spec,
  args: ["-c", "printf 'failed start sandbox checkout\\nno space left on device\\n'; exit 1"],
})

/** Git over `repoDir` with every checkout in a sandbox on this disk, starting at `state`. */
const sandboxed = (repoDir: string, exec: SeedExec, state: SandboxState = "absent") =>
  Layer.unwrapEffect(
    Effect.map(Ref.make(state), (held) =>
      GitCliLayer(repoDir).pipe(
        Layer.provide(
          Layer.mergeAll(seedProcess(exec), Layer.succeed(Sandboxes, runnerHere(held))),
        ),
        Layer.orDie,
      ),
    ),
  )

/** `effect` run with a provider that holds a turn's calls, as Claude's hook does. */
const holdingCalls = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.provideServiceEffect(
    effect,
    Provider,
    Effect.map(Provider, (provider) => ({ ...provider, gatesCommandsFor: () => true })),
  )

/** The log's tags, without the stage times between them. */
const untimed = (tags: readonly string[]): readonly string[] =>
  tags.filter((tag) => tag !== "StageTimed")

const has =
  (tag: string) =>
  (tags: readonly string[]): boolean =>
    tags.includes(tag)

/** The trak's checkout path, once `WorktreeReady` is on its log. */
const checkoutOf = (id: TrakId) =>
  Effect.gen(function* () {
    yield* logged(id, has("WorktreeReady"))
    const worktree = replayHistory(id, yield* (yield* Store).events(id)).worktree
    if (worktree === undefined) throw new Error("no worktree after WorktreeReady")
    return worktree.path
  })

/** Wait until the scripted CLI has been asked for `count` composer turns. */
const composerAsked = (agentLog: Effect.Effect<AgentLog>, count: number) =>
  Effect.repeat(agentLog, {
    until: (log) => composerRuns(log).length >= count,
    schedule: Schedule.spaced("5 millis"),
  }).pipe(Effect.timeout("20 seconds"), Effect.orDie)

/** A command run in `sh` in `cwd`, as a hook is: whether it has exited yet, and how it ended. */
const inSh = (command: string, cwd: string) => {
  let exited = false
  const child = spawn("sh", ["-c", command], { cwd })
  let out = ""
  let err = ""
  child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()))
  child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()))
  const ended = new Promise<{ code: number | null; out: string; err: string }>((resolve) =>
    child.on("close", (code) => {
      exited = true
      resolve({ code, out, err })
    }),
  )
  return { ended: Effect.promise(() => ended), exited: () => exited }
}

describe("a new sandbox's first turn beside its seed", () => {
  it("starts before the seed ends, and a held call runs on the checked-out trak branch once it does", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    await onGit.runFlowWithAgentLog(
      [composer("work")],
      (id, agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const created = yield* Effect.fork(holdingCalls(create(id, "Add a --json flag")))
          const checkout = yield* checkoutOf(id)
          yield* composerAsked(agentLog, 1)
          // The turn was spawned, and the seed has not cloned anything.
          expect(existsSync(join(checkout, ".git"))).toBe(false)
          const gate = composerRuns(yield* agentLog)[0]?.seedGate
          expect(gate).toMatchObject({
            statusFile: join(checkout, ".orkestra", ".seed", "status"),
            waitSeconds: 600,
          })
          if (gate === undefined) return
          expect(existsSync(gate.statusFile)).toBe(false)
          const held = inSh(
            `${claudeSeedHold(gate.statusFile, gate.waited)}; git rev-parse --abbrev-ref HEAD`,
            checkout,
          )
          expect(held.exited()).toBe(false)

          yield* Deferred.succeed(release, undefined)
          expectAwaitingProposal(yield* Fiber.join(created))
          const ran = yield* held.ended
          expect(ran.code).toBe(0)
          const [told, branch] = ran.out.trim().split("\n")
          expect(branch).toBe(`trak/${id}`)
          // What the model is told: how long the call waited.
          expect(told).toMatch(
            /^\{"hookSpecificOutput":\{"hookEventName":"PreToolUse","additionalContext":"This call waited \d+ s for the trak's checkout/,
          )
          expect(readFileSync(gate.statusFile, "utf8")).toBe("passed\n")
          // The turn answered after the seed passed, since what follows it needs the checkout.
          expect(untimed(yield* logTags(id))).toEqual([
            "TrakCreated",
            "SeedStarted",
            "WorktreeReady",
            "SeedPassed",
            "ComposerReturned",
          ])
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "Held", release }))),
      library(),
    )
  }, 30_000)

  it("waits for the seed before it starts, on a CLI that cannot hold a call", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    await onGit.runFlowWithAgentLog(
      [composer("work")],
      (id, agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const created = yield* Effect.fork(create(id, "Add a --json flag"))
          yield* checkoutOf(id)
          expect(composerRuns(yield* agentLog)).toHaveLength(0)

          yield* Deferred.succeed(release, undefined)
          expectAwaitingProposal(yield* Fiber.join(created))
          const asked = composerRuns(yield* agentLog)
          expect(asked).toHaveLength(1)
          expect(asked[0]?.seedGate).toBeUndefined()
          expect(untimed(yield* logTags(id))).toEqual([
            "TrakCreated",
            "SeedStarted",
            "WorktreeReady",
            "SeedPassed",
            "ComposerReturned",
          ])
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "Held", release }))),
      library(),
    )
  }, 30_000)

  it("seeds a sandbox found already there before the turn, as it always did, with no gate", async () => {
    await onGit.runFlowWithAgentLog(
      [composer("work")],
      (id, agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          expectAwaitingProposal(yield* holdingCalls(create(id, "Add a --json flag")))
          expect(composerRuns(yield* agentLog)[0]?.seedGate).toBeUndefined()
          // No seed ran beside the work: the sandbox was seeded before the turn.
          expect(untimed(yield* logTags(id))).toEqual([
            "TrakCreated",
            "WorktreeReady",
            "ComposerReturned",
          ])
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "Runs" }, "stopped"))),
      library(),
    )
  }, 30_000)
})

describe("a seed that fails beside the first turn", () => {
  it("fails the waiting call with the seed's error, and stops the trak as a failed checkout", async () => {
    await onGit.runFlowWithAgentLog(
      [composer("work")],
      (id, _agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const trak = yield* holdingCalls(create(id, "Add a --json flag"))
          expect(trak.state).toMatchObject({
            _tag: "Failed",
            kind: "worktree",
            error: "start sandbox checkout: no space left on device",
          })
          expect(trak.seed).toBe("failed")
          const events = yield* (yield* Store).events(id)
          expect(untimed(yield* logTags(id))).toEqual([
            "TrakCreated",
            "SeedStarted",
            "WorktreeReady",
            "SeedFailed",
          ])
          expect(events.at(-1)).toMatchObject({
            _tag: "SeedFailed",
            reason: "start sandbox checkout: no space left on device",
          })

          const checkout = yield* checkoutOf(id)
          const status = join(checkout, ".orkestra", ".seed", "status")
          const refused = yield* inSh(claudeSeedHold(status, "waited"), checkout).ended
          expect(refused.code).toBe(2)
          expect(refused.out).toBe("")
          expect(refused.err).toContain("the trak branch could not be cloned into this sandbox")
          expect(refused.err).toContain("start sandbox checkout: no space left on device")
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "Fails" }))),
      library(),
    )
  }, 30_000)

  it("files no session for the composer's turn killed before its CLI announced one, and the retry starts a new one", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    const failed = Effect.runSync(Ref.make(false))
    await onGit.runFlowWithAgentLog(
      [composerHangs(), composer("work")],
      (id, agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const created = yield* Effect.fork(holdingCalls(create(id, "Add a --json flag")))
          yield* composerAsked(agentLog, 1)
          yield* Deferred.succeed(release, undefined)
          const trak = yield* Fiber.join(created)
          expect(trak.state).toMatchObject({ _tag: "Failed", kind: "worktree" })
          expect(trak.failedFrom?._tag).toBe("Composing")
          expect(trak.composerSession).toBeUndefined()
          const last = (yield* (yield* Store).events(id)).at(-1)
          expect(last?._tag).toBe("SeedFailed")
          expect(last).not.toHaveProperty("sessionId")

          const retried = yield* holdingCalls(advance(id, Events.restarted(undefined)))
          expectAwaitingProposal(retried)
          const runs = composerRuns(yield* agentLog)
          expect(runs).toHaveLength(2)
          expect(runs[1]?.resumeFrom).toBeUndefined()
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "FailsOnceHeld", release, failed }))),
      library(),
    )
  }, 30_000)
})
