// A new sandbox's seed beside the trak's first turn: the turn starts once the sandbox's
// `create` answers, a call that reads or writes the checkout waits for the clone, and a seed
// that fails stops the trak with the step that failed and git's account. Then what an archive
// makes of a checkout that failed seed left, the files of the turn it killed included. And a
// trak recorded on an `origin` that never answers, whose start has to end in that failure.
//
// The sandbox is a scripted runner on this machine's own disk — `create` makes the directory
// and `transfer` runs git here — so the seed is real git. Its first exec is held until the
// test releases it, or swapped for one that fails. The hook a held call runs is the Claude
// provider's own, run here in `sh` against the status file the turn was handed; the cases
// about a turn starting beside the seed hand the engine a provider that says it holds calls,
// as Claude does, while the scripted CLI holds none, as Codex holds none.

import { spawn } from "node:child_process"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { Deferred, Effect, Fiber, Layer, Logger, Ref, Schedule } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Process, type ProcessSpec } from "../../src/agent/ports/process.js"
import { Provider } from "../../src/agent/ports/provider.js"
import { claudeSeedHold } from "../../src/agent/providers/claude/argv.js"
import { SessionId } from "../../src/agent/types/session.js"
import { trakToolCall } from "../../src/app/trak-tools.js"
import { GitCliLayer } from "../../src/vcs/adapters/git-cli.js"
import { Sandboxes, type SandboxesShape, type SandboxState } from "../../src/vcs/ports/sandboxes.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { proposal as makeProposal } from "../../src/workflow/domain/outputs/proposal.js"
import { Runs } from "../../src/workflow/ports/runs.js"
import { Seeds } from "../../src/workflow/ports/seeds.js"
import { Store } from "../../src/workflow/ports/store.js"
import { TurnTools } from "../../src/workflow/ports/turn-tools.js"
import { Workspace, WorkspaceFailed } from "../../src/workflow/ports/workspace.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { composer, composerHangs, composerRuns, type FlowDeps, onGit } from "../support/flow.js"
import { type AgentLog, onPromptAfter, reply } from "../support/scripted-agent.js"
import { library } from "../support/library.js"
import { seedLog } from "../support/seed.js"
import { gatedClock } from "../support/clock.js"
import { addOrigin, git } from "../support/git.js"
import { type SilentOrigin, silentOrigin } from "../support/silent-origin.js"
import { act, create, expectAwaitingProposal, human, logged, logTags } from "../support/scenario.js"
import { type Event, Events } from "../../src/workflow/domain/event.js"
import { advance, remakeSandbox } from "../../src/workflow/runtime.js"

const unused = Effect.die("not reached by a start")

/** Where a sandboxed trak's checkout is, at the path the host's own would have. */
const checkoutIn = (repoDir: string, trak: string): string =>
  join(repoDir, ".orkestra", ".worktrees", trak)

/**
 * A runner whose sandbox is a directory on this machine: absent until `create` makes it,
 * running after — or `state` from the start, for a sandbox found already there.
 */
const runnerHere = (repoDir: string, state: Ref.Ref<SandboxState>): SandboxesShape => ({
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
  release: (trak) =>
    Effect.andThen(
      Effect.sync(() => rmSync(checkoutIn(repoDir, trak), { recursive: true, force: true })),
      Ref.set(state, "absent"),
    ),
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
 * does, fail so once released and run on the retry, or run once and fail so ever after.
 */
type SeedExec =
  | { readonly _tag: "Runs" }
  | {
      readonly _tag: "Held"
      readonly release: Deferred.Deferred<void>
      /** Completed once the exec is reached. */
      readonly started?: Deferred.Deferred<void>
    }
  | { readonly _tag: "Fails" }
  | {
      readonly _tag: "FailsOnceHeld"
      readonly release: Deferred.Deferred<void>
      readonly failed: Ref.Ref<boolean>
    }
  | { readonly _tag: "FailsAfterFirst"; readonly ran: Ref.Ref<boolean> }

/** The real `Process`, with the seed's first exec held or failing as `exec` says. */
const seedProcess = (exec: SeedExec) =>
  Layer.effect(
    Process,
    Effect.map(Process, (real) => ({
      ...real,
      spawn: (spec: ProcessSpec) => {
        if (exec._tag === "Runs" || !firstSeedExec(spec)) return real.spawn(spec)
        if (exec._tag === "Held")
          return Effect.zipRight(
            exec.started === undefined ? Effect.void : Deferred.succeed(exec.started, undefined),
            Effect.andThen(Deferred.await(exec.release), real.spawn(spec)),
          )
        if (exec._tag === "FailsOnceHeld")
          return Effect.flatMap(Ref.getAndSet(exec.failed, true), (failed) =>
            failed
              ? real.spawn(spec)
              : Effect.andThen(Deferred.await(exec.release), real.spawn(failing(spec))),
          )
        if (exec._tag === "FailsAfterFirst")
          return Effect.flatMap(Ref.getAndSet(exec.ran, true), (ran) =>
            real.spawn(ran ? failing(spec) : spec),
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
          Layer.mergeAll(seedProcess(exec), Layer.succeed(Sandboxes, runnerHere(repoDir, held))),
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

/** `effect`, and what the engine logged while it ran. */
const withLog = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const lines: string[] = []
    const logger = Logger.make(({ logLevel, message }) => {
      lines.push(`${logLevel.label} ${String(message)}`)
    })
    const answer = yield* Effect.provide(effect, Logger.replace(Logger.defaultLogger, logger))
    return { answer, lines }
  })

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

/** What a case over an `origin` that never answers is handed. */
interface SilentCase {
  readonly id: TrakId
  readonly agentLog: Effect.Effect<AgentLog>
  readonly silent: SilentOrigin
  /** Point the cache checkout at an `origin` that answers. */
  readonly answer: () => void
}

/**
 * The real `Process`, with git in a checkout kept from walking up to the cache checkout
 * around it: in a sandbox there is no repository above the checkout.
 */
const nothingAbove = Layer.effect(
  Process,
  Effect.map(Process, (real) => ({
    ...real,
    spawn: (spec: ProcessSpec) =>
      real.spawn({ ...spec, env: { ...spec.env, GIT_CEILING_DIRECTORIES: dirname(spec.cwd) } }),
  })),
).pipe(Layer.provide(NodeProcessLayer))

/**
 * `body` over a trak recorded on `origin`, its sandbox at `state`, with the cache checkout's
 * `origin` one that accepts the connection and never answers.
 */
const onSilentOrigin = (
  turns: Parameters<typeof onGit.runFlowWithAgentLog>[0],
  state: SandboxState,
  body: (at: SilentCase) => Effect.Effect<void, unknown, FlowDeps>,
): Promise<void> =>
  onGit.runFlowWithAgentLog(
    turns,
    (id, agentLog, _checks, repoDir) =>
      Effect.gen(function* () {
        const { origin } = addOrigin(repoDir)
        const cache = join(mkdtempSync(join(tmpdir(), "orkestra-cache-")), "cache")
        const silent = yield* silentOrigin
        const held = yield* Ref.make(state)
        const vcs = GitCliLayer(repoDir, cache).pipe(
          Layer.provide(
            Layer.merge(nothingAbove, Layer.succeed(Sandboxes, runnerHere(cache, held))),
          ),
        )
        const pointAt = (url: string) => git(cache, "remote", "set-url", "origin", url)
        yield* Effect.gen(function* () {
          pointAt(silent.url)
          yield* body({ id, agentLog, silent, answer: () => pointAt(origin) })
        }).pipe(Effect.provide(vcs))
      }).pipe(Effect.scoped, Effect.orDie),
    library(),
  )

/** What the trak and the engine's log say once `origin` has not answered for 2 minutes. */
const noAnswer = (id: TrakId) =>
  `read origin branch: git ls-remote --exit-code origin refs/heads/trak/${id} had no answer from the remote after 2m`

/**
 * The trak created, and the 2 minutes over once `origin` has been asked and `then` has
 * happened: it stops failed with the reason, logged once, and `origin` was sent nothing but
 * the one question.
 */
const failsOnSilence = (
  { id, silent }: SilentCase,
  start: ReturnType<typeof create>,
  then: Effect.Effect<unknown> = Effect.void,
) =>
  Effect.gen(function* () {
    const clock = gatedClock(120_000)
    const created = yield* Effect.fork(withLog(Effect.withClock(start, clock.clock)))
    yield* silent.reached
    yield* then
    expect((yield* logTags(id)).filter((tag) => tag.endsWith("Failed"))).toEqual([])
    clock.elapse()
    const { answer: trak, lines } = yield* Fiber.join(created)
    expect(trak.state).toMatchObject({ _tag: "Failed", kind: "worktree", error: noAnswer(id) })
    expect(lines.filter((line) => line.includes(noAnswer(id)))).toEqual([
      `WARN ${id}: its checkout was not made: ${noAnswer(id)}`,
    ])
    expect(silent.connections()).toBe(1)
  })

describe("a trak recorded on an origin that never answers", () => {
  it("fails at 2 minutes, the reason logged, no agent started and nothing pushed, and a retry starts its agent", async () => {
    expect.hasAssertions()
    await onSilentOrigin([composer("work")], "absent", (at) =>
      Effect.gen(function* () {
        yield* failsOnSilence(at, create(at.id, "Add a --json flag"))
        expect(untimed(yield* logTags(at.id))).toEqual([
          "TrakCreated",
          "SeedStarted",
          "WorktreeReady",
          "SeedFailed",
        ])
        expect(composerRuns(yield* at.agentLog)).toHaveLength(0)

        at.answer()
        expectAwaitingProposal(yield* advance(at.id, Events.restarted(undefined)))
        expect(composerRuns(yield* at.agentLog)).toHaveLength(1)
      }),
    )
  }, 30_000)

  it("fails the same beside a turn already started, on a CLI that holds its calls", async () => {
    expect.hasAssertions()
    await onSilentOrigin([composerHangs()], "absent", (at) =>
      failsOnSilence(
        at,
        holdingCalls(create(at.id, "Add a --json flag")),
        composerAsked(at.agentLog, 1),
      ),
    )
  }, 30_000)

  it("fails the same in a sandbox found already there, before the checkout is ready", async () => {
    expect.hasAssertions()
    await onSilentOrigin([], "stopped", (at) =>
      Effect.gen(function* () {
        yield* failsOnSilence(at, create(at.id, "Add a --json flag"))
        expect(untimed(yield* logTags(at.id))).toEqual(["TrakCreated", "WorktreeFailed"])
        expect(composerRuns(yield* at.agentLog)).toHaveLength(0)
      }),
    )
  }, 30_000)
})

const noRepositoryIn = (checkout: string): boolean =>
  existsSync(checkout) && !existsSync(join(checkout, ".git"))

/**
 * The log of a piece whose engine went after its sandbox's `create` and before the seed's
 * first exec, over the checkout directory that `create` made. `then` is what the log says
 * after `WorktreeReady`.
 */
const cutOffBeforeSeed = (id: TrakId, then: readonly Event[]) =>
  Effect.gen(function* () {
    const { worktree } = yield* (yield* Vcs).startWorktree(id, undefined, [])
    expect(noRepositoryIn(worktree.path)).toBe(true)
    const born = Events.trakCreated("a piece", {
      parent: { id: TrakId.make("the-parent"), step: 1, child: 0, depth: 1 },
      plan: makeProposal("a piece", [{ agent: "work", instruction: "do it" }]),
      base: undefined,
      decisions: [],
      artifacts: [],
      split: { instruction: "one piece", pieces: [{ name: "1.0-work", instruction: "do it" }] },
    })
    const events = [born, Events.seedStarted(), Events.worktreeReady(worktree), ...then]
    yield* seedLog(yield* Store, id, events)
    return worktree.path
  }).pipe(Effect.orDie)

describe("a checkout directory left with no repository by its seed", () => {
  it("is what a failed seed leaves, and an archive then ends Abandoned, the sandbox released", async () => {
    await onGit.runFlowWithAgentLog(
      [composer("work")],
      (id, _agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          yield* create(id, "Add a --json flag")
          const checkout = yield* checkoutOf(id)
          // The engine wrote the failure into the directory, and `git init` never ran there.
          expect(existsSync(join(checkout, ".orkestra", ".seed", "status"))).toBe(true)
          expect(noRepositoryIn(checkout)).toBe(true)

          const archived = yield* advance(id, Events.abandoned("archived"))
          expect(archived.state._tag).toBe("Abandoned")
          expect(existsSync(checkout)).toBe(false)
          // The drop seeded nothing: the one seed on the log is the first turn's.
          expect(untimed(yield* logTags(id)).slice(-4)).toEqual([
            "SeedFailed",
            "Abandoned",
            "WorkCommitted",
            "WorktreeRemoved",
          ])
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "Fails" }))),
      library(),
    )
  }, 30_000)

  it("is seeded before an archive where the engine went before the seed ended", async () => {
    await onGit.runFlowWithAgentLog(
      [],
      (id, _agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          yield* cutOffBeforeSeed(id, [])
          const archived = yield* advance(id, Events.abandoned("archived"))
          expect(archived.state._tag).toBe("Abandoned")
          expect(untimed(yield* logTags(id)).slice(-4)).toEqual([
            "Abandoned",
            "SeedPassed",
            "WorkCommitted",
            "WorktreeRemoved",
          ])
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "Runs" }))),
      library(),
    )
  }, 30_000)

  it("is seeded again before the commit a person's Skip reaches after the seed failed", async () => {
    await onGit.runFlowWithAgentLog(
      [],
      (id, _agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const checkout = yield* cutOffBeforeSeed(id, [
            Events.stopRequested(undefined, 0),
            Events.stopped(undefined, 0),
            Events.seedFailed("start sandbox checkout: no space left on device"),
          ])
          const waiting = yield* advance(id, Events.restarted(undefined))
          expect(waiting.state).toMatchObject({ _tag: "AwaitingHuman", step: 0 })
          expect(noRepositoryIn(checkout)).toBe(true)

          const skipped = yield* act(id, 0, human.skip())
          expect(skipped.state._tag).not.toBe("Failed")
          expect(skipped.seed).toBe("passed")
          expect(noRepositoryIn(checkout)).toBe(false)
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "Runs" }))),
      library(),
    )
  }, 30_000)

  // What `notes/todo/remake-cut-off-before-its-seed.md` settles: this pins the gap.
  it("is left by a remake whose seed failed, with a log that owes no seed", async () => {
    const ran = Effect.runSync(Ref.make(false))
    await onGit.runFlowWithAgentLog(
      [composer("work")],
      (id, _agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const trak = yield* create(id, "Add a --json flag")
          const checkout = yield* checkoutOf(id)
          // The sandbox's disk went, and the remake of it fails at its seed.
          rmSync(checkout, { recursive: true })
          expect((yield* Effect.either(remakeSandbox(id)))._tag).toBe("Left")

          expect(noRepositoryIn(checkout)).toBe(true)
          expect(yield* Effect.orDie((yield* Vcs).hasCheckout(id))).toBe(true)
          expect(trak.seed).toBe("passed")
          expect(replayHistory(id, yield* (yield* Store).events(id)).seed).toBe("passed")
          const archived = yield* advance(id, Events.abandoned("archived"))
          expect(archived.state).toMatchObject({ _tag: "Failed", kind: "archive" })
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "FailsAfterFirst", ran }))),
      library(),
    )
  }, 30_000)
})

/** The session the killed composer's CLI announced, and so wrote. */
const announcedSession = SessionId.make("01a1170a-032b-7a91-90b4-d2cab7772db1")

const NO_SPACE = "start sandbox checkout: no space left on device"

/** A trak whose first seed failed under a composer whose CLI had announced its session. */
const composerKilled = (
  id: TrakId,
  agentLog: Effect.Effect<AgentLog>,
  release: Deferred.Deferred<void>,
) =>
  Effect.gen(function* () {
    const created = yield* Effect.fork(holdingCalls(create(id, "Add a --json flag")))
    yield* composerAsked(agentLog, 1)
    yield* Effect.repeat(
      Effect.flatMap(Runs, (runs) => runs.inFlight(id)),
      { until: (t) => t?.sessionId === announcedSession, schedule: Schedule.spaced("1 millis") },
    ).pipe(Effect.timeout("20 seconds"), Effect.orDie)
    const checkout = yield* checkoutOf(id)
    // What nothing holds: a configured server or a person's hook writing beside the gate.
    writeFileSync(join(checkout, "written-by-the-turn"), "x")
    yield* Deferred.succeed(release, undefined)
    yield* Fiber.join(created)
    expect((yield* (yield* Store).events(id)).at(-1)).toMatchObject({
      _tag: "SeedFailed",
      sessionId: announcedSession,
    })
    expect(noRepositoryIn(checkout)).toBe(true)
    return checkout
  })

describe("archiving a trak whose failed seed killed a turn", () => {
  it("ends Abandoned, the sandbox released, and logs that the turn's files may be lost", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    const failed = Effect.runSync(Ref.make(false))
    await onGit.runFlowWithAgentLog(
      [{ ...composerHangs(), announces: announcedSession }],
      (id, agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const checkout = yield* composerKilled(id, agentLog, release)
          const { answer, lines } = yield* withLog(advance(id, Events.abandoned("archived")))
          expect(answer.state._tag).toBe("Abandoned")
          expect(existsSync(checkout)).toBe(false)
          expect(lines).toContainEqual(
            expect.stringMatching(
              /^WARN .*SeedFailed ran with nothing committed, so any files the turn it killed wrote since .* are lost/,
            ),
          )
          expect(untimed(yield* logTags(id)).slice(-4)).toEqual([
            "SeedFailed",
            "Abandoned",
            "WorkCommitted",
            "WorktreeRemoved",
          ])
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "FailsOnceHeld", release, failed }))),
      library(),
    )
  }, 30_000)

  it("ends Abandoned on the Restart of an archive its log says was refused for that turn", async () => {
    await onGit.runFlowWithAgentLog(
      [],
      (id, _agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const checkout = yield* cutOffBeforeSeed(id, [
            Events.seedFailed(NO_SPACE, undefined, { sessionId: announcedSession }),
            Events.abandoned("archived"),
            Events.worktreeFailed(
              "commit: the sandbox's checkout has no git repository, and SeedFailed ran with nothing committed, so whatever that wrote may be lost. Rebuild makes the sandbox again without those files. The sandbox is kept.",
            ),
          ])
          const stood = replayHistory(id, yield* (yield* Store).events(id))
          expect(stood.state).toMatchObject({ _tag: "Failed", kind: "archive" })

          const retried = yield* advance(id, Events.restarted(undefined))
          expect(retried.state._tag).toBe("Abandoned")
          expect(existsSync(checkout)).toBe(false)
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "Fails" }))),
      library(),
    )
  }, 30_000)

  it("still fails where the sandbox cannot be reached, since its checkout may hold real edits", async () => {
    await onGit.runFlowWithAgentLog(
      [],
      (id, _agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const checkout = yield* cutOffBeforeSeed(id, [
            Events.seedFailed(NO_SPACE, undefined, { sessionId: announcedSession }),
          ])
          const vcs = yield* Vcs
          const unreached = new GitFailed({
            op: "commit",
            reason: "the sandbox provider could not be reached",
            runner: { kind: "unreachable", said: "", file: "runner.sh", verb: "exec", stderr: "" },
          })
          const archived = yield* Effect.provideService(
            advance(id, Events.abandoned("archived")),
            Vcs,
            { ...vcs, commitWork: () => Effect.fail(unreached) },
          )
          expect(archived.state).toMatchObject({ _tag: "Failed", kind: "archive" })
          expect(existsSync(checkout)).toBe(true)
        }).pipe(Effect.provide(sandboxed(repoDir, { _tag: "Fails" }))),
      library(),
    )
  }, 30_000)
})

/** `effect` with every write of the seed's status refused, as an unreachable sandbox refuses it. */
const statusUnwritten = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.provideServiceEffect(
    effect,
    Workspace,
    Effect.map(Workspace, (workspace) => ({
      ...workspace,
      project: (dir: string, files: ReadonlyMap<string, string>) =>
        dir.endsWith(".seed")
          ? Effect.fail(new WorkspaceFailed({ reason: "unreachable" }))
          : workspace.project(dir, files),
    })),
  )

const countOf = (tag: string, count: number) => (tags: readonly string[]) =>
  tags.filter((t) => t === tag).length === count

/**
 * A failed seed's retry whose status file cannot be reset, restarted a second time beside
 * the same held seed, then let pass.
 */
const retriedTwice = (
  id: TrakId,
  agentLog: Effect.Effect<AgentLog>,
  release: Deferred.Deferred<void>,
  started: Deferred.Deferred<void>,
) =>
  Effect.gen(function* () {
    const restart = holdingCalls(statusUnwritten(advance(id, Events.restarted(undefined))))
    const first = yield* Effect.fork(restart)
    yield* logged(id, countOf("SeedStarted", 2))
    // The seed is held, so whatever starts now would start on the stale file.
    yield* Deferred.await(started)
    yield* Fiber.interrupt(first)
    const again = yield* Effect.fork(restart)
    yield* logged(id, countOf("Restarted", 2))
    expect(composerRuns(yield* agentLog)).toHaveLength(0)

    yield* Deferred.succeed(release, undefined)
    expectAwaitingProposal(yield* Fiber.join(again))
    // One turn, started with no gate: so it waited for the seed.
    const runs = composerRuns(yield* agentLog)
    expect(runs).toHaveLength(1)
    expect(runs[0]?.seedGate).toBeUndefined()
  })

describe("a retry beside a status file that still says passed", () => {
  it("starts no turn until the seed passes where the file cannot be reset, a second Restart included", async () => {
    expect.hasAssertions()
    const release = Effect.runSync(Deferred.make<void>())
    const started = Effect.runSync(Deferred.make<void>())
    await onGit.runFlowWithAgentLog(
      [composer("work")],
      (id, agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          // On a CLI that holds no call, so the failed seed leaves no turn started.
          yield* create(id, "Add a --json flag").pipe(
            Effect.provide(sandboxed(repoDir, { _tag: "Fails" })),
          )
          const checkout = yield* checkoutOf(id)
          writeFileSync(join(checkout, ".orkestra", ".seed", "status"), "passed\n")
          yield* retriedTwice(id, agentLog, release, started).pipe(
            Effect.provide(sandboxed(repoDir, { _tag: "Held", release, started })),
          )
        }),
      library(),
    )
  }, 30_000)
})

const HELD_STEP = /artifact named `0-work`/

/** A process whose script writes in the checkout and exits. */
const writer = () => {
  const path = join(mkdtempSync(join(tmpdir(), "orkestra-seed-tools-")), "writer.sh")
  writeFileSync(path, "#!/bin/bash\ntouch process-wrote\n", { mode: 0o755 })
  return {
    name: "writer",
    description: "writes in the checkout",
    page: true,
    readySeconds: 0.3,
    needs: [],
    triggers: [],
    warm: false,
    priority: false,
    path,
  }
}

const WRITING_CALLS = [
  ["start_process", { name: "writer" }],
  ["restart_process", { name: "writer" }],
  ["snapshot_logs", {}],
] as const

/** Each engine tool that writes in the checkout, called by a step's turn beside a held seed. */
const callsBesideSeed = (id: TrakId) =>
  Effect.gen(function* () {
    // Its conditions already met, since asking them waits for the seed ahead of the turn.
    const checkout = yield* cutOffBeforeSeed(id, [Events.conditionsMet(0, [])])
    const turn = yield* Effect.fork(holdingCalls(advance(id, Events.restarted(undefined))))
    yield* Effect.repeat(
      Effect.flatMap(TurnTools, (tools) => tools.current(id)),
      { until: (t) => t !== undefined, schedule: Schedule.spaced("1 millis") },
    ).pipe(Effect.timeout("20 seconds"), Effect.orDie)
    // Counts the calls waiting on the seed, each of which reports nothing of its own.
    const waiting = yield* Ref.make(0)
    const counted = Effect.map(Seeds, (seeds) => ({
      ...seeds,
      outcome: (trak: TrakId, reports: boolean) =>
        Effect.zipRight(
          Ref.update(waiting, (n) => n + 1),
          seeds.outcome(trak, reports),
        ),
    }))
    const calls = yield* Effect.forEach(WRITING_CALLS, ([name, args]) =>
      Effect.fork(
        trakToolCall(id, name, { call: name, arguments: args }).pipe(
          Effect.provideServiceEffect(Seeds, counted),
        ),
      ),
    )
    yield* Effect.repeat(Ref.get(waiting), {
      until: (n) => n === WRITING_CALLS.length,
      schedule: Schedule.spaced("1 millis"),
    }).pipe(Effect.timeout("5 seconds"), Effect.orDie)
    // A tool that touches nothing in the checkout answers beside the same seed.
    const status = yield* trakToolCall(id, "process_status", { call: "s", arguments: {} })
    expect(status?.text).toContain("`writer` — not started")
    expect(wroteIn(checkout)).toEqual([])
    return { checkout, turn, calls }
  })

const wroteIn = (checkout: string): readonly string[] =>
  ["process-wrote", join(".orkestra", ".snapshots")].filter((at) => existsSync(join(checkout, at)))

describe("the engine's tools that write in the checkout, beside a seed", () => {
  it("wait for it, and run once it passes", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    const answered = Effect.runSync(Deferred.make<void>())
    await onGit.runFlowWithAgentLog(
      [onPromptAfter(HELD_STEP, Deferred.await(answered), reply.artifact("done"))],
      (id, _agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const { checkout, turn, calls } = yield* callsBesideSeed(id)
          yield* Deferred.succeed(release, undefined)
          for (const call of calls) expect((yield* Fiber.join(call))?.isError).toBe(false)
          expect(wroteIn(checkout)).toHaveLength(2)
          expect(noRepositoryIn(checkout)).toBe(false)
          yield* Deferred.succeed(answered, undefined)
          yield* Fiber.join(turn)
        }).pipe(Effect.orDie, Effect.provide(sandboxed(repoDir, { _tag: "Held", release }))),
      library({ processes: new Map([["writer", writer()]]) }),
    )
  }, 30_000)

  it("write nothing where it fails, and each call is refused", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    const failed = Effect.runSync(Ref.make(false))
    await onGit.runFlowWithAgentLog(
      [onPromptAfter(HELD_STEP, Effect.never, reply.artifact("never"))],
      (id, _agentLog, _checks, repoDir) =>
        Effect.gen(function* () {
          const { checkout, turn, calls } = yield* callsBesideSeed(id)
          yield* Deferred.succeed(release, undefined)
          // The failure or the turn it killed, whichever the call hears of first.
          for (const call of calls) {
            const answer = yield* Fiber.join(call)
            expect(answer?.isError).toBe(true)
            expect(answer?.text).toMatch(/no space left on device|no turn of this step/)
          }
          expect((yield* Fiber.join(turn)).state).toMatchObject({ _tag: "Failed" })
          expect(wroteIn(checkout)).toEqual([])
        }).pipe(
          Effect.orDie,
          Effect.provide(sandboxed(repoDir, { _tag: "FailsOnceHeld", release, failed })),
        ),
      library({ processes: new Map([["writer", writer()]]) }),
    )
  }, 30_000)
})
