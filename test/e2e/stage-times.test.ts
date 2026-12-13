// How long each stage of a trak's start took, as its log keeps it: the host's git work, then
// creating or resuming its sandbox and seeding it — or the checkout on this machine — and
// every stage a runner's verb reported during the start, under the runner's own name.
//
// The sandbox is a scripted runner on this machine's own disk — `create` makes the
// directory and `transfer` runs git here — so the seed runs real git while the stages each
// verb reports are the script's. The recorder is the one the engine hands its preparations
// at boot.

import { execFileSync } from "node:child_process"
import { mkdirSync } from "node:fs"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { stageTimesToLog } from "../../src/app/layers.js"
import { GitCliLayer } from "../../src/vcs/adapters/git-cli.js"
import {
  type RunnerStages,
  Sandboxes,
  type SandboxesShape,
  type SandboxState,
  type StatusAnswer,
} from "../../src/vcs/ports/sandboxes.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import { MemoryPreparationLayer } from "../../src/workflow/adapters/preparation-memory.js"
import { PubSubFeedLayer } from "../../src/workflow/adapters/feed-pubsub.js"
import { MemoryLocksLayer } from "../../src/workflow/adapters/locks-memory.js"
import { MemoryStoreLayer } from "../../src/workflow/adapters/store-memory.js"
import { decide } from "../../src/workflow/domain/decide.js"
import { type Event, Events } from "../../src/workflow/domain/event.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { EngineVersion } from "../../src/workflow/ports/engine-version.js"
import { Locks } from "../../src/workflow/ports/locks.js"
import { Store } from "../../src/workflow/ports/store.js"
import { testRepo } from "../support/vcs-fixture.js"

const unused = Effect.die("not reached by a start")

/** What a scripted runner's verbs answer beside doing their work. */
interface Script {
  readonly state: SandboxState
  readonly status?: RunnerStages
  readonly create?: RunnerStages
  readonly transfer?: RunnerStages
}

/** A runner whose sandbox is a directory on this machine, and whose verbs answer `script`. */
const scriptedRunner = (script: Script): SandboxesShape => ({
  inUse: Effect.succeed(true),
  holds: () => Effect.succeed(true),
  placeOf: (path) => Effect.succeed({ trak: "t1", path }),
  project: Effect.succeed(undefined),
  create: (_trak, path) =>
    Effect.sync((): RunnerStages => {
      mkdirSync(path, { recursive: true })
      return script.create ?? {}
    }),
  status: () =>
    Effect.succeed(
      script.status === undefined
        ? script.state
        : ({ state: script.state, ...script.status } satisfies StatusAnswer),
    ),
  idOf: () => Effect.succeed(undefined),
  list: unused,
  release: () => unused,
  kill: () => unused,
  expose: () => unused,
  reach: () => unused,
  healthThrough: () => unused,
  transfer: (_trak, op, cwd, path, args) =>
    Effect.try({
      try: (): RunnerStages => {
        execFileSync("git", args(path), { cwd, stdio: "pipe" })
        return script.transfer ?? {}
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
  awake: () => unused,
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

const id = TrakId.make("t1")

/**
 * Trak `t1`'s log after `createWorktree` — under `runner`, or on this machine with none —
 * then a fetch of its work, which is a transfer outside any preparation.
 */
const startedLog = (runner: SandboxesShape | undefined) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.flatMap(testRepo, (repo) => {
        const preparation = MemoryPreparationLayer.pipe(Layer.provide(PubSubFeedLayer))
        const stores = Layer.mergeAll(
          MemoryStoreLayer,
          MemoryLocksLayer,
          Layer.succeed(EngineVersion, "test"),
        )
        const git = GitCliLayer(repo).pipe(
          Layer.provide(
            Layer.mergeAll(
              NodeProcessLayer,
              preparation,
              runner === undefined ? Layer.empty : Layer.succeed(Sandboxes, runner),
            ),
          ),
        )
        return Effect.gen(function* () {
          yield* stageTimesToLog
          const store = yield* Store
          const locks = yield* Locks
          yield* store.append(
            id,
            [Events.trakCreated("Add a --json flag")],
            yield* locks.fenced(id, 0),
          )
          const vcs = yield* Vcs
          yield* vcs.createWorktree(id)
          yield* vcs.fetchWork(id)
          return yield* store.events(id)
        }).pipe(Effect.provide(Layer.mergeAll(git, stores, preparation)))
      }),
    ),
  )

/** Each `StageTimed` as `<verb>:<stage>`, or `<stage>` for the engine's own, in order. */
const stagesIn = (events: readonly Event[]): readonly string[] =>
  events.flatMap((e) =>
    e._tag === "StageTimed" ? [e.verb === undefined ? e.stage : `${e.verb}:${e.stage}`] : [],
  )

/** Every `StageTimed` carries a duration in milliseconds, and none here failed. */
const timedWell = (events: readonly Event[]): boolean =>
  events.every(
    (e) => e._tag !== "StageTimed" || (Number.isFinite(e.ms) && e.ms >= 0 && e.failed !== true),
  )

describe("a trak's start, timed on its log", () => {
  it("in a fresh sandbox logs the host's git work, creating and seeding", async () => {
    const events = await startedLog(scriptedRunner({ state: "absent" }))
    expect(stagesIn(events)).toEqual(["HostGit", "Creating", "Seeding"])
    expect(timedWell(events)).toBe(true)
  }, 20_000)

  it("after an idle stop logs resuming in place of creating", async () => {
    const events = await startedLog(scriptedRunner({ state: "stopped" }))
    expect(stagesIn(events)).toEqual(["HostGit", "Resuming", "Seeding"])
  }, 20_000)

  it("on the engine's machine logs the checkout", async () => {
    const events = await startedLog(undefined)
    expect(stagesIn(events)).toEqual(["Checkout"])
    expect(timedWell(events)).toBe(true)
  }, 20_000)

  it("keeps each stage the runner reported, under its name and verb, and none after the start", async () => {
    const events = await startedLog(
      scriptedRunner({
        state: "absent",
        status: { stages: [{ name: "lookup", ms: 120 }] },
        create: {
          stages: [
            { name: "template", ms: 40 },
            { name: "fork", ms: 2100 },
            { name: "start", ms: 5300, failed: true },
          ],
        },
        // The seed's push reports this; so would the fetch after the start, which logs nothing.
        transfer: { stages: [{ name: "push", ms: 800 }] },
      }),
    )
    expect(stagesIn(events)).toEqual([
      "HostGit",
      "status:lookup",
      "create:template",
      "create:fork",
      "create:start",
      "Creating",
      "transfer:push",
      "Seeding",
    ])
    expect(events.filter((e) => e._tag === "StageTimed" && e.verb !== undefined)).toMatchObject([
      { stage: "lookup", verb: "status", ms: 120 },
      { stage: "template", verb: "create", ms: 40 },
      { stage: "fork", verb: "create", ms: 2100 },
      { stage: "start", verb: "create", ms: 5300, failed: true },
      { stage: "push", verb: "transfer", ms: 800 },
    ])
  }, 20_000)

  it("with a runner that reports none, adds only the engine's times, which move nothing", async () => {
    const events = await startedLog(scriptedRunner({ state: "absent" }))
    const without = events.filter((e) => e._tag !== "StageTimed")
    expect(without.map((e) => e._tag)).toEqual(["TrakCreated"])
    expect(events.every((e) => e._tag !== "StageTimed" || e.verb === undefined)).toBe(true)
    const trak = replayHistory(id, without)
    expect(replayHistory(id, events)).toEqual(trak)
    // Each decides what any observation does: the trak stays where it was.
    const decided = events.filter((e) => e._tag === "StageTimed").map((e) => decide(trak, e))
    expect(decided).toEqual([0, 1, 2].map(() => decide(trak, Events.setupPassed())))
  }, 20_000)
})
