// How long each stage of a trak's start took, as its log keeps it: the host's git work, then
// creating or resuming its sandbox and seeding it — or the checkout on this machine — and
// every stage a runner's verb reported during the start, under the runner's own name.
//
// The sandbox is a scripted runner on this machine's own disk — `create` makes the
// directory and `transfer` runs git here — so the seed runs real git while the stages each
// verb reports are the script's. The recorder is the one the engine hands its preparations
// at boot. The wake after an idle stop is the runner layer's own spawn, which enters
// `Resuming` as the port asks; `wokenLog` stands in for it.

import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Context, Deferred, Effect, Either, FiberRef, Layer, Ref, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { EventDto } from "@orkestra/shared/dto/log"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { toEventDto } from "../../src/app/dto.js"
import { stageTimesToLog } from "../../src/app/layers.js"
import { GitCliLayer } from "../../src/vcs/adapters/git-cli.js"
import {
  type RunnerStages,
  Sandboxes,
  type SandboxesShape,
  type SandboxState,
  type StatusAnswer,
} from "../../src/vcs/ports/sandboxes.js"
import { Preparation } from "../../src/vcs/ports/preparation.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { PreparingPhase } from "../../src/vcs/types/preparing.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import { MemoryPreparationLayer } from "../../src/workflow/adapters/preparation-memory.js"
import { PubSubFeedLayer } from "../../src/workflow/adapters/feed-pubsub.js"
import { MemoryLocksLayer } from "../../src/workflow/adapters/locks-memory.js"
import { MemoryStoreLayer } from "../../src/workflow/adapters/store-memory.js"
import { decide } from "../../src/workflow/domain/decide.js"
import { Event, Events } from "../../src/workflow/domain/event.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { EngineVersion } from "../../src/workflow/ports/engine-version.js"
import { MemorySeedsLayer } from "../../src/workflow/adapters/seeds-memory.js"
import { Locks, type LocksShape } from "../../src/workflow/ports/locks.js"
import { Seeds } from "../../src/workflow/ports/seeds.js"
import { StoreFenced } from "../../src/workflow/ports/store-errors.js"
import { Store, type StoreShape } from "../../src/workflow/ports/store.js"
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
const startedLog = (runner: SandboxesShape | undefined, repository = testRepo) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.flatMap(repository, (repo) => {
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

/**
 * Trak `t1`'s log after two commands in its idle-stopped sandbox, each run as the runner
 * layer's spawn runs one: held awake, and inside `Resuming` where `awake` found the sandbox
 * stopped, so the first command is the one that starts it.
 */
const wokenLog = () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const state = yield* Ref.make<SandboxState>("stopped")
      const woke = yield* Ref.make(false)
      const runner: SandboxesShape = {
        ...scriptedRunner({ state: "stopped" }),
        awake: () =>
          Effect.as(
            Effect.flatMap(Ref.get(state), (now) => Ref.set(woke, now === "stopped")),
            0,
          ),
        resuming: () => Ref.getAndSet(woke, false),
      }
      const command = Ref.set(state, "running")
      const spawn = Effect.scoped(
        Effect.gen(function* () {
          yield* runner.awake("t1")
          if (yield* runner.resuming("t1")) {
            yield* (yield* Preparation).enter("t1", PreparingPhase.Resuming())
          }
          yield* command
        }),
      )
      yield* stageTimesToLog
      const store = yield* Store
      const locks = yield* Locks
      yield* store.append(id, [Events.trakCreated("Add a --json flag")], yield* locks.fenced(id, 0))
      yield* spawn
      yield* spawn
      return yield* store.events(id)
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          MemoryPreparationLayer.pipe(Layer.provide(PubSubFeedLayer)),
          MemoryStoreLayer,
          MemoryLocksLayer,
          Layer.succeed(EngineVersion, "test"),
        ),
      ),
    ),
  )

/** Whether `event` survives the JSON a store writes it as and reads it back from. */
const readsBack = (event: Event): boolean =>
  Either.isRight(
    Schema.decodeUnknownEither(Event)(JSON.parse(JSON.stringify(Schema.encodeSync(Event)(event)))),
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

/** `testRepo` with a bare clone of itself as `origin`, fetched, whose `origin/HEAD` names `main`. */
const withOrigin = Effect.tap(testRepo, (repo) =>
  Effect.sync(() => {
    const origin = join(mkdtempSync(join(tmpdir(), "orkestra-stage-origin-")), "origin.git")
    execFileSync("git", ["clone", "--quiet", "--bare", repo, origin])
    execFileSync("git", ["remote", "add", "origin", origin], { cwd: repo })
    execFileSync("git", ["fetch", "--quiet", "origin"], { cwd: repo })
    execFileSync("git", ["remote", "set-head", "origin", "main"], { cwd: repo })
  }),
)

/** The seed's own stages where nothing is cloned: the first exec, the whole branch pushed, and its checkout. */
const PUSHED = ["Clone", "Push", "CheckOutBranch"]

describe("a trak's start, timed on its log", () => {
  it("in a fresh sandbox logs the host's git work, creating and each stage of seeding", async () => {
    const events = await startedLog(scriptedRunner({ state: "absent" }))
    expect(stagesIn(events)).toEqual(["HostGit", "Creating", ...PUSHED, "Seeding"])
    expect(timedWell(events)).toBe(true)
  }, 20_000)

  it("where origin holds the branch logs the clone, and the unshallow after the seed", async () => {
    const events = await startedLog(scriptedRunner({ state: "absent" }), withOrigin)
    expect(stagesIn(events)).toEqual(["HostGit", "Creating", "Clone", "Seeding", "Unshallow"])
    expect(timedWell(events)).toBe(true)
  }, 20_000)

  it("that finds its sandbox stopped logs resuming in place of creating", async () => {
    const events = await startedLog(scriptedRunner({ state: "stopped" }))
    expect(stagesIn(events)).toEqual(["HostGit", "Resuming", ...PUSHED, "Seeding"])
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
      "Clone",
      "transfer:push",
      "Push",
      "CheckOutBranch",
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
    // Each event is counted, and nothing else moves.
    expect(replayHistory(id, events)).toEqual({ ...trak, logged: events.length })
    // Each decides what any observation does: the trak stays where it was.
    const timed = events.filter((e) => e._tag === "StageTimed")
    expect(timed).toHaveLength(6)
    expect(timed.map((e) => decide(trak, e))).toEqual(
      timed.map(() => decide(trak, Events.setupPassed())),
    )
  }, 20_000)

  it("after an idle stop logs the wake the runner's spawn makes as resuming, once", async () => {
    const events = await wokenLog()
    expect(stagesIn(events)).toEqual(["Resuming"])
    expect(timedWell(events)).toBe(true)
  })

  it("drops a runner stage whose time is not a finite number of zero or more", async () => {
    const events = await startedLog(
      scriptedRunner({
        state: "absent",
        create: {
          stages: [
            { name: "nan", ms: Number.NaN },
            { name: "forever", ms: Number.POSITIVE_INFINITY },
            { name: "backwards", ms: -5 },
            { name: "fork", ms: 2100 },
          ],
        },
      }),
    )
    expect(stagesIn(events)).toEqual(["HostGit", "create:fork", "Creating", ...PUSHED, "Seeding"])
    expect(events.every(readsBack)).toBe(true)
    // And the event's schema refuses one outright, rather than storing it as `null`.
    expect(() => Events.stageTimed({ stage: "nan", ms: Number.NaN })).toThrow(/finite/)
    expect(() => Events.stageTimed({ stage: "forever", ms: Number.POSITIVE_INFINITY })).toThrow(
      /finite/,
    )
  }, 20_000)
})

describe("a stage a command in a sandbox reported, under verb exec", () => {
  it("reads back from the store and through the wire as it was written", () => {
    const event = Events.stageTimed({
      stage: "restore",
      verb: "exec",
      ms: 1800,
      failed: true,
    })
    expect(readsBack(event)).toBe(true)
    const wire: unknown = JSON.parse(JSON.stringify(Schema.encodeSync(EventDto)(toEventDto(event))))
    expect(Schema.decodeUnknownSync(EventDto)(wire)).toMatchObject({
      _tag: "StageTimed",
      stage: "restore",
      verb: "exec",
      ms: 1800,
      failed: true,
    })
  })

  it("lands on the trak's log through the recorder the engine hands its preparations", async () => {
    const events = await Effect.runPromise(
      Effect.gen(function* () {
        yield* stageTimesToLog
        const store = yield* Store
        const locks = yield* Locks
        yield* store.append(
          id,
          [Events.trakCreated("Add a --json flag")],
          yield* locks.fenced(id, 0),
        )
        yield* (yield* Preparation).stageEnded("t1", {
          stage: "start",
          verb: "exec",
          ms: 640,
        })
        return yield* store.events(id)
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            MemoryPreparationLayer.pipe(Layer.provide(PubSubFeedLayer)),
            MemoryStoreLayer,
            MemoryLocksLayer,
            Layer.succeed(EngineVersion, "test"),
          ),
        ),
      ),
    )
    expect(stagesIn(events)).toEqual(["exec:start"])
    expect(events.filter((e) => e._tag === "StageTimed")).toMatchObject([
      { stage: "start", verb: "exec", ms: 640 },
    ])
    // An observation like the others: the trak is where its creation left it, the event
    // counted and nothing else moved.
    expect(replayHistory(id, events)).toEqual({
      ...replayHistory(
        id,
        events.filter((e) => e._tag !== "StageTimed"),
      ),
      logged: events.length,
    })
  })
})

// Two engine copies over one store, as an external store has them: one lease for the trak,
// whose fence grows on every take, and a store that refuses an append carrying a fence the
// lease has moved past. An append with no fence is a press's, and the store takes it. Each
// copy's drive hands its fence to the appends made in its fiber, as `Locks` says; the rest
// of each copy is the engine's own — its preparations, its recorder and its seed runs.

/** `inner`, refusing an append whose fence is no longer the lease's. */
const fencedStore = (inner: StoreShape, lease: Ref.Ref<number>): StoreShape => ({
  ...inner,
  append: (trak, events, at) =>
    Effect.flatMap(Ref.get(lease), (held) =>
      at.fence !== undefined && at.fence !== held
        ? Effect.fail(new StoreFenced({ id: trak, fence: at.fence }))
        : inner.append(trak, events, at),
    ),
})

/** One engine copy over `store`, whose drives take `lease` and fence their appends with it. */
const copyOver = (store: StoreShape, lease: Ref.Ref<number>) =>
  Effect.gen(function* () {
    const permits = yield* Effect.provide(Locks, MemoryLocksLayer)
    const fence = FiberRef.unsafeMake<number | undefined>(undefined)
    const locks: LocksShape = {
      ...permits,
      withDrive: (trak) => (effect) =>
        Effect.flatMap(
          Ref.updateAndGet(lease, (n) => n + 1),
          (taken) => Effect.locally(permits.withDrive(trak)(effect), fence, taken),
        ),
      fenced: (_trak, after) =>
        Effect.map(FiberRef.get(fence), (held) =>
          held === undefined ? { after } : { after, fence: held },
        ),
    }
    return yield* Layer.build(
      Layer.mergeAll(
        MemoryPreparationLayer.pipe(Layer.provide(PubSubFeedLayer)),
        MemorySeedsLayer,
        Layer.succeed(Store, store),
        Layer.succeed(Locks, locks),
        Layer.succeed(EngineVersion, "test"),
      ),
    )
  })

/**
 * Trak `t1`'s log after the first copy's drive starts a seed whose stage is still running,
 * the second copy takes the trak and appends `Restarted` where `taken`, and the first copy
 * then lets go of its seed run, as `Drives.letGo` does, which ends the stage.
 */
const leaseMovedLog = (taken: boolean) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const lease = yield* Ref.make(0)
        const store = fencedStore(yield* Effect.provide(Store, MemoryStoreLayer), lease)
        const first = yield* copyOver(store, lease)
        const second = yield* copyOver(store, lease)
        yield* store.append(id, [Events.trakCreated("Add a --json flag")], { after: 0 })

        const entered = yield* Deferred.make<void>()
        yield* Effect.gen(function* () {
          yield* stageTimesToLog
          const preparation = yield* Preparation
          const seeding = Effect.scoped(
            Effect.andThen(
              preparation.enter("t1", PreparingPhase.Seeding()),
              Effect.andThen(Deferred.succeed(entered, undefined), Effect.never),
            ),
          )
          yield* (yield* Locks).withDrive(id)((yield* Seeds).start(id, seeding, true))
          yield* Deferred.await(entered)
        }).pipe(Effect.provide(first))

        if (taken) {
          yield* Effect.gen(function* () {
            const locks = yield* Locks
            yield* locks.withDrive(id)(
              Effect.gen(function* () {
                const log = yield* store.events(id)
                yield* store.append(
                  id,
                  [Events.restarted(undefined)],
                  yield* locks.fenced(id, log.length),
                )
              }),
            )
          }).pipe(Effect.provide(second))
        }

        yield* Effect.flatMap(Seeds, (seeds) => seeds.stop(id)).pipe(
          Effect.provide(Context.pick(Seeds)(first)),
        )
        return yield* store.events(id)
      }),
    ),
  )

describe("a stage time from a copy that lost the trak's lease", () => {
  it("still lands while the copy that started the seed holds the lease", async () => {
    const events = await leaseMovedLog(false)
    expect(stagesIn(events)).toEqual(["Seeding"])
  })

  it("is refused once another copy has taken the trak and appended Restarted", async () => {
    const events = await leaseMovedLog(true)
    const restarted = events.findIndex((e) => e._tag === "Restarted")
    expect(restarted).toBeGreaterThan(0)
    expect(stagesIn(events.slice(restarted))).toEqual([])
  })
})
