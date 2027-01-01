// An engine's start as the traks' logs go: the archived set filled from saved summaries, the
// summaries a start and an append save, and one read of each log shared until the start ends.
// Starts are made over one memory store, each read counted at it; the last block boots the
// whole engine on SQLite.

import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import {
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  PubSub,
  Schedule,
  type Scope,
  Stream,
} from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { liveTrak } from "../../src/app/archive.js"
import { archiveFillLayer, SAVES_AFTER, START_LIMIT } from "../../src/app/archive-fill.js"
import { type EngineActions, EngineActionsLayer } from "../../src/app/engine-actions.js"
import type { EngineHandle } from "../../src/app/engine-handle.js"
import { PublicPeopleLayer } from "../../src/app/people.js"
import { StartReadsLayer } from "../../src/app/start-reads.js"
import { MemoryArchiveLayer } from "../../src/workflow/adapters/archive-memory.js"
import { PubSubFeedLayer } from "../../src/workflow/adapters/feed-pubsub.js"
import { MemoryIdleLayer } from "../../src/workflow/adapters/idle-memory.js"
import { MemoryLocksLayer } from "../../src/workflow/adapters/locks-memory.js"
import { MemoryStoreLayer } from "../../src/workflow/adapters/store-memory.js"
import { publishingStore } from "../../src/workflow/adapters/store-publishing.js"
import { type Event, Events } from "../../src/workflow/domain/event.js"
import { SUMMARY_FORMAT } from "../../src/workflow/domain/summary.js"
import { GoalId, TrakId, UserId } from "../../src/workflow/domain/trak.js"
import { Archive } from "../../src/workflow/ports/archive.js"
import type { Idle } from "../../src/workflow/ports/idle.js"
import type { Locks } from "../../src/workflow/ports/locks.js"
import { type StartPass, StartReads } from "../../src/workflow/ports/start-reads.js"
import { Store, type StoreShape } from "../../src/workflow/ports/store.js"
import { StoreFailed, StoreUndecodable } from "../../src/workflow/ports/store-errors.js"
import { type StoreChange, StoreWatch } from "../../src/workflow/ports/store-watch.js"
import { gatedClock, skippingClock } from "../support/clock.js"
import { timesRead } from "../support/counting-store.js"
import { emptyProject, type Given, probe, started } from "../support/in-process.js"
import { seedLog } from "../support/seed.js"

const ROOT = TrakId.make("root")
const CHILD = TrakId.make("child")
const OF_GOAL = TrakId.make("of-goal")
const LIVE = TrakId.make("live")
const FAILED = TrakId.make("failed")
const GOAL = GoalId.make("goal-1")
const [ANN, BOB] = [UserId.make("gh:1"), UserId.make("gh:2")]
const PASSES: readonly StartPass[] = ["conversations", "conditions", "forge", "goals"]

const putAway = (title: string, owner?: UserId): readonly Event[] => [
  Events.trakCreated(title, undefined, "manual", false, owner),
  Events.abandoned("no"),
]

const childOf = (parent: TrakId): Event =>
  Events.trakCreated(
    "one piece",
    {
      parent: { id: parent, step: 0, child: 0, depth: 1 },
      plan: { type: "proposal", title: "A child", steps: [{ agent: "work", instruction: "x" }] },
      base: undefined,
      decisions: [],
      artifacts: [],
      split: { instruction: "split it", pieces: [{ name: "a", instruction: "x" }] },
    },
    "manual",
    false,
    ANN,
  )

const LOGS: readonly (readonly [TrakId, readonly Event[]])[] = [
  [
    ROOT,
    [
      Events.trakCreated("the root", undefined, "manual", false, ANN),
      Events.shareChanged(BOB, "drive"),
      Events.abandoned("no"),
    ],
  ],
  [CHILD, [childOf(ROOT), Events.abandoned("no")]],
  [OF_GOAL, [Events.trakForGoal("for the goal", "auto", GOAL), Events.abandoned("no")]],
  [LIVE, [Events.trakCreated("still going", undefined, "manual", false, BOB)]],
  // Its archive failed after the ending, so the last ending on its log is not where it stands.
  [FAILED, [...putAway("back on the list"), Events.worktreeFailed("git refused")]],
]
const ARCHIVED = [ROOT, CHILD, OF_GOAL]

/** One store that outlives the engines started on it, what was read, and what it refuses. */
interface Kept {
  readonly store: StoreShape
  readonly reads: TrakId[]
  /** Every trak a save was asked for, refused or not. */
  readonly asked: TrakId[]
  readonly refuse: { summaries: boolean; saves: boolean; events: TrakId | undefined }
}

const no = (what: string) => Effect.fail(new StoreFailed({ reason: `no ${what}` }))

const keptStore = Effect.gen(function* () {
  const inner = yield* Store
  const reads: TrakId[] = []
  const asked: TrakId[] = []
  const refuse: Kept["refuse"] = { summaries: false, saves: false, events: undefined }
  const store: StoreShape = {
    ...inner,
    events: (id) =>
      Effect.suspend(() => {
        reads.push(id)
        return refuse.events === id
          ? Effect.fail(new StoreUndecodable({ reason: `trak ${id}: not an event` }))
          : inner.events(id)
      }),
    summaries: () => Effect.suspend(() => (refuse.summaries ? no("load") : inner.summaries())),
    saveSummary: (id, ...rest) =>
      Effect.suspend(() => {
        asked.push(id)
        return refuse.saves ? no("save") : inner.saveSummary(id, ...rest)
      }),
  }
  for (const [id, log] of LOGS) yield* inner.append(id, log, { after: 0 })
  return { store, reads, asked, refuse } satisfies Kept
})

type Services = Store | Archive | Idle | Locks | StartReads | EngineActions

/** Start an engine on `kept`, run `body` in it, and stop it. */
const start = <A, E>(
  kept: Kept,
  body: Effect.Effect<A, E, Services | Scope.Scope>,
  { saves = true, watch }: { saves?: boolean; watch?: Layer.Layer<StoreWatch> } = {},
) =>
  Effect.suspend(() => {
    kept.reads.length = 0
    const layers = archiveFillLayer(saves).pipe(
      Layer.provideMerge(publishingStore(Layer.succeed(Store, kept.store))),
      Layer.provideMerge(
        Layer.mergeAll(
          PubSubFeedLayer,
          MemoryArchiveLayer,
          MemoryIdleLayer,
          StartReadsLayer,
          MemoryLocksLayer,
          EngineActionsLayer,
        ),
      ),
    )
    const watched = watch === undefined ? layers : layers.pipe(Layer.provideMerge(watch))
    return Effect.scoped(Effect.provide(body, watched))
  })

/** Every first pass ended, and the engine answering: what the saves wait for. */
const passAll = Effect.flatMap(StartReads, (reads) =>
  Effect.zipRight(Effect.forEach(PASSES, reads.passed), reads.answering),
)

const until = <E, R>(asked: Effect.Effect<boolean, E, R>) =>
  Effect.repeat(asked, { until: (yes) => yes, schedule: Schedule.spaced("1 millis") }).pipe(
    Effect.timeout("10 seconds"),
  )

const savedIds = (kept: Kept) =>
  Effect.map(kept.store.summaries(), (all) => all.map((s) => String(s.id)).sort())

/** Whether `count` summaries are saved. */
const savedCount = (kept: Kept, count: number) =>
  Effect.map(savedIds(kept), (ids) => ids.length === count)

const allCurrent = (kept: Kept) =>
  Effect.map(kept.store.summaries(), (all) =>
    all.every((s) => s.summary.events === s.logged && s.summary.format === SUMMARY_FORMAT),
  )

/** A start whose passes end, and every summary it owes saved. */
const startAndSave = (kept: Kept) =>
  start(kept, Effect.zipRight(passAll, until(savedCount(kept, ARCHIVED.length))))

/** Everything a surface asks the archived set. */
const archivedView = Effect.gen(function* () {
  const archive = yield* Archive
  const ids = [...ARCHIVED, LIVE, FAILED]
  return {
    parentless: [...(yield* archive.parentless)].sort(),
    found: yield* archive.matching("", Number.POSITIVE_INFINITY),
    each: yield* Effect.forEach(ids, (id) =>
      Effect.all({ id: Effect.succeed(id), access: archive.access(id), owed: archive.owed(id) }),
    ),
  }
})

const run = <A, E>(body: (kept: Kept) => Effect.Effect<A, E, Scope.Scope>): Promise<A> =>
  Effect.runPromise(
    Effect.scoped(Effect.flatMap(keptStore, body)).pipe(
      Effect.provide(MemoryStoreLayer),
      Effect.withClock(skippingClock(Duration.toMillis(SAVES_AFTER))),
      Effect.orDie,
    ),
  )

it("a start from summaries opens no archived trak's log and each other's once, and knows what the logs say", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      // No summaries yet, as on a store an older release wrote.
      const fromLogs = yield* start(kept, archivedView)
      expect(kept.reads.toSorted()).toEqual(LOGS.map(([id]) => id).toSorted())
      yield* startAndSave(kept)

      const fromSummaries = yield* start(
        kept,
        Effect.gen(function* () {
          for (const [id] of LOGS) yield* liveTrak(id)
          return yield* archivedView
        }),
      )
      expect(kept.reads.toSorted()).toEqual([FAILED, LIVE])
      expect(fromSummaries).toEqual(fromLogs)
      expect(fromSummaries.parentless).toEqual([OF_GOAL, ROOT])
      const access = new Map(fromSummaries.each.map((e) => [e.id, e.access]))
      expect(access.get(ROOT)).toMatchObject({ owner: ANN, shares: new Map([[BOB, "drive"]]) })
      expect(access.get(ROOT)?.above).toBeUndefined()
      expect(access.get(CHILD)?.above).toEqual({ trak: ROOT })
      expect(access.get(OF_GOAL)?.above).toEqual({ goal: GOAL })
      expect(access.get(LIVE)).toBeUndefined()
      expect(access.get(FAILED)).toBeUndefined()
    }),
  ))

it("a start from summaries reads the log where a summary is short, of another format or missing, and saves a new one", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      yield* startAndSave(kept)
      const saved = new Map((yield* kept.store.summaries()).map((s) => [s.id, s.summary]))
      const ofGoal = saved.get(OF_GOAL)
      if (ofGoal === undefined) throw new Error("nothing saved")
      // An older release appends to one, and another carries a format this build does not make.
      yield* seedLog(kept.store, ROOT, [Events.worktreeRemoved()])
      const { log } = yield* kept.store.versions(OF_GOAL)
      const other = { ...ofGoal, format: SUMMARY_FORMAT + 1, title: "not this" }
      yield* kept.store.saveSummary(OF_GOAL, other, log)
      // One made again under its id has no summary, and is live.
      yield* kept.store.remove(CHILD)
      yield* kept.store.append(CHILD, [childOf(ROOT)], { after: 0 })

      yield* start(
        kept,
        Effect.gen(function* () {
          expect(kept.reads.toSorted()).toEqual([CHILD, FAILED, LIVE, OF_GOAL, ROOT].toSorted())
          const archive = yield* Archive
          expect(yield* archive.holds(CHILD)).toBe(false)
          expect((yield* archive.matching("goal", 9)).map((t) => t.title)).toEqual(["for the goal"])
          yield* passAll
          yield* until(allCurrent(kept))
        }),
      )
      yield* start(kept, Effect.void)
      expect(kept.reads.toSorted()).toEqual([CHILD, FAILED, LIVE])
    }),
  ))

it("a start from summaries reads every log where the summaries cannot be loaded", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      yield* startAndSave(kept)
      const expected = yield* start(kept, archivedView)
      kept.refuse.summaries = true
      expect(yield* start(kept, archivedView)).toEqual(expected)
      expect(kept.reads).toHaveLength(LOGS.length)
    }),
  ))

it("a start from summaries leaves out a log it cannot decode, and tries it again at the next start", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      kept.refuse.events = CHILD
      const others = [OF_GOAL, ROOT]
      yield* start(
        kept,
        Effect.gen(function* () {
          expect(yield* (yield* Archive).holds(CHILD)).toBe(false)
          expect(yield* (yield* Archive).holds(ROOT)).toBe(true)
          yield* passAll
          yield* until(savedCount(kept, others.length))
        }),
      )
      expect(yield* savedIds(kept)).toEqual(others)
      yield* start(kept, Effect.void)
      expect(kept.reads).toContain(CHILD)
      expect(kept.reads).not.toContain(ROOT)
    }),
  ))

it("a start from summaries saves nothing before the start is over, and nothing at all on a drill", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      yield* start(kept, Effect.void)
      expect(yield* savedIds(kept)).toEqual([])
      const idle = Effect.zipRight(passAll, Effect.repeatN(Effect.yieldNow(), 100))
      yield* start(kept, idle, { saves: false })
      expect(yield* savedIds(kept)).toEqual([])
    }),
  ))

it("a start from summaries saves nothing until the engine answers, though its passes have ended", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      yield* start(
        kept,
        Effect.gen(function* () {
          const reads = yield* StartReads
          yield* Effect.forEach(PASSES, reads.passed)
          yield* reads.ended
          yield* Effect.repeatN(Effect.yieldNow(), 100)
          expect(kept.asked).toEqual([])
          yield* reads.answering
          yield* until(savedCount(kept, ARCHIVED.length))
        }),
      )
    }),
  ))

it("a start from summaries starts, appends and reads where no summary can be saved", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      kept.refuse.saves = true
      yield* start(
        kept,
        Effect.gen(function* () {
          const store = yield* Store
          yield* seedLog(store, LIVE, [Events.abandoned("no")])
          yield* passAll
          yield* until(Effect.sync(() => kept.asked.length === 1 + ARCHIVED.length))
          expect(yield* (yield* Archive).holds(LIVE)).toBe(true)
          expect(yield* liveTrak(LIVE)).toBeUndefined()
          expect(yield* store.events(LIVE)).toHaveLength(2)
        }),
      )
    }),
  ))

it("an append that leaves a trak archived saves its summary, which the next start uses until an append brings the trak back", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      yield* start(
        kept,
        Effect.flatMap(Store, (store) => seedLog(store, LIVE, [Events.abandoned("no")])),
      )
      expect(yield* savedIds(kept)).toEqual([LIVE])
      yield* start(
        kept,
        Effect.gen(function* () {
          expect(timesRead(kept.reads, LIVE)).toBe(0)
          expect(yield* (yield* Archive).holds(LIVE)).toBe(true)
          yield* seedLog(yield* Store, LIVE, [Events.worktreeFailed("git refused")])
          expect((yield* liveTrak(LIVE))?.trak.state._tag).toBe("Failed")
        }),
      )
      yield* start(
        kept,
        Effect.gen(function* () {
          expect((yield* liveTrak(LIVE))?.trak.state._tag).toBe("Failed")
        }),
      )
    }),
  ))

const lengthOf = (id: TrakId) => Effect.map(liveTrak(id), (live) => live?.events.length)

it("the shared read of a start is dropped by an append and by a remove, for the next reader", () =>
  run((kept) =>
    start(
      kept,
      Effect.gen(function* () {
        const store = yield* Store
        expect(yield* lengthOf(LIVE)).toBe(1)
        expect(timesRead(kept.reads, LIVE)).toBe(1)
        yield* store.append(LIVE, [Events.worktreeFailed("no git")], { after: 1 })
        expect(yield* lengthOf(LIVE)).toBe(2)
        yield* store.remove(LIVE)
        expect(yield* lengthOf(LIVE)).toBe(0)
      }),
    ),
  ))

it("the shared read of a start is let go of once every first pass has ended, and not before", () =>
  run((kept) =>
    start(
      kept,
      Effect.gen(function* () {
        const reads = yield* StartReads
        yield* Effect.forEach(PASSES.slice(1), reads.passed)
        yield* lengthOf(LIVE)
        expect(timesRead(kept.reads, LIVE)).toBe(1)
        yield* reads.passed("conversations")
        yield* lengthOf(LIVE)
        yield* lengthOf(LIVE)
        expect(timesRead(kept.reads, LIVE)).toBe(3)
      }),
    ),
  ))

it("the shared read of a start is let go of at the time limit where a first pass never ends, and the summaries saved", () => {
  const { clock, elapse } = gatedClock(60_000)
  expect(String(START_LIMIT)).toContain("1m")
  return run((kept) =>
    start(
      kept,
      Effect.gen(function* () {
        const reads = yield* StartReads
        yield* Effect.forEach(PASSES.slice(1), reads.passed)
        yield* reads.answering
        yield* lengthOf(LIVE)
        expect(timesRead(kept.reads, LIVE)).toBe(1)
        // Elapsed again each time round: the limit's sleep may not have begun yet.
        yield* until(
          Effect.sync(elapse).pipe(
            Effect.zipRight(savedIds(kept)),
            Effect.map((ids) => ids.length === ARCHIVED.length),
          ),
        )
        yield* lengthOf(LIVE)
        expect(timesRead(kept.reads, LIVE)).toBe(2)
      }),
    ).pipe(Effect.withClock(clock)),
  )
})

interface Sharing {
  readonly reads: StartReads["Type"]
  readonly load: Effect.Effect<undefined>
  readonly loads: () => number
  readonly letGo: Effect.Effect<unknown>
}

/** `StartReads` by itself, begun, with a load that waits to be let go of. */
const sharing = <A, E>(body: (at: Sharing) => Effect.Effect<A, E>) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const reads = yield* StartReads
      yield* reads.begin
      const gate = yield* Deferred.make<void>()
      let loads = 0
      const load = Effect.suspend(() => {
        loads += 1
        return Effect.as(Deferred.await(gate), undefined)
      })
      const letGo = Deferred.succeed(gate, undefined)
      return yield* body({ reads, load, loads: () => loads, letGo })
    }).pipe(Effect.provide(StartReadsLayer), Effect.orDie),
  )

it("two readers of one log share one read made at the same moment", () =>
  sharing(
    Effect.fn(function* ({ reads, load, loads, letGo }: Sharing) {
      const both = yield* Effect.fork(
        Effect.all([reads.read(LIVE, load), reads.read(LIVE, load)], {
          concurrency: "unbounded",
        }),
      )
      yield* until(Effect.sync(() => loads() > 0))
      yield* letGo
      yield* Fiber.join(both)
      yield* reads.read(LIVE, load)
      expect(loads()).toBe(1)
    }),
  ))

it("two readers of one log do not keep one the log moved under", () =>
  sharing(
    Effect.fn(function* ({ reads, load, loads, letGo }: Sharing) {
      const first = yield* Effect.fork(reads.read(LIVE, load))
      yield* until(Effect.sync(() => loads() === 1))
      yield* reads.drop(LIVE)
      yield* letGo
      yield* Fiber.join(first)
      yield* reads.read(LIVE, load)
      expect(loads()).toBe(2)
    }),
  ))

it("two readers of one log do not keep one that failed", () =>
  sharing(
    Effect.fn(function* ({ reads, load, loads, letGo }: Sharing) {
      yield* letGo
      const failed = yield* Effect.exit(reads.read(LIVE, no("read")))
      expect(Exit.isFailure(failed)).toBe(true)
      yield* reads.read(LIVE, load)
      expect(loads()).toBe(1)
    }),
  ))

it("two readers of one log read again where the one reading was interrupted", () =>
  sharing(
    Effect.fn(function* ({ reads, load, loads, letGo }: Sharing) {
      const first = yield* Effect.fork(reads.read(LIVE, load))
      yield* until(Effect.sync(() => loads() === 1))
      const second = yield* Effect.fork(reads.read(LIVE, load))
      yield* Effect.yieldNow()
      yield* Fiber.interrupt(first)
      yield* until(Effect.sync(() => loads() === 2))
      yield* letGo
      expect(Exit.isSuccess(yield* Fiber.await(second))).toBe(true)
    }),
  ))

/** The store's news of writes, which `say` sends. */
const news = Effect.map(PubSub.unbounded<StoreChange>(), (changes) => ({
  say: (id: TrakId, seq: number) =>
    PubSub.publish(changes, { of: "trak", key: id, kind: "log", seq }),
  layer: Layer.succeed(StoreWatch, {
    subscribe: Effect.map(PubSub.subscribe(changes), (queue) => Stream.fromQueue(queue)),
    wake: () => Effect.void,
    events: () => Effect.succeed([]),
    transcript: () => Effect.succeed([]),
  }),
}))

it("a start under an external store forgets what it read of a trak another copy writes to, archived ones included", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      yield* startAndSave(kept)
      const { say, layer } = yield* news
      yield* start(
        kept,
        Effect.gen(function* () {
          const archive = yield* Archive
          expect(yield* archive.holds(ROOT)).toBe(true)
          // Another copy's appends: straight to the store, past this engine's decorator.
          yield* seedLog(kept.store, ROOT, [Events.worktreeFailed("git refused")])
          yield* seedLog(kept.store, LIVE, [Events.worktreeFailed("no git")])
          yield* seedLog(kept.store, CHILD, [Events.worktreeRemoved()])
          yield* say(ROOT, 4)
          yield* say(CHILD, 3)
          yield* say(LIVE, 2)
          yield* until(Effect.map(liveTrak(LIVE), (live) => live?.events.length === 2))
          expect((yield* liveTrak(ROOT))?.trak.state._tag).toBe("Failed")
          expect(yield* archive.holds(CHILD)).toBe(true)
        }),
        { watch: layer },
      )
    }),
  ))

it("a start under an external store hears a write made while it was loading the summaries", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      yield* startAndSave(kept)
      const { say, layer } = yield* news
      // The load answers what it read before the write, after the news of it has gone out.
      const overtaken: StoreShape = {
        ...kept.store,
        summaries: () =>
          Effect.tap(kept.store.summaries(), () =>
            seedLog(kept.store, ROOT, [Events.worktreeFailed("git refused")]).pipe(
              Effect.zipRight(say(ROOT, 4)),
              Effect.zipRight(Effect.repeatN(Effect.yieldNow(), 100)),
              Effect.orDie,
            ),
          ),
      }
      yield* start(
        { ...kept, store: overtaken },
        Effect.gen(function* () {
          yield* until(Effect.map(liveTrak(ROOT), (live) => live !== undefined))
          expect((yield* liveTrak(ROOT))?.trak.state._tag).toBe("Failed")
        }),
        { watch: layer },
      )
    }),
  ))

it("a start under an external store drops the shared read of this engine's own append before the news of it", () =>
  run(
    Effect.fn(function* (kept: Kept) {
      const { layer } = yield* news
      yield* start(
        kept,
        Effect.gen(function* () {
          yield* (yield* Store).append(LIVE, [Events.worktreeFailed("no git")], { after: 1 })
          expect((yield* liveTrak(LIVE))?.events).toHaveLength(2)
        }),
        { watch: layer },
      )
    }),
  ))

/** How many archived traks a host's `people` layer finds in the set as it is built. */
const seenByPeople = (seen: number[]) => () => ({
  people: PublicPeopleLayer.pipe(
    Layer.provide(
      Layer.effectDiscard(
        Effect.gen(function* () {
          const archive = Option.getOrThrow(yield* Effect.serviceOption(Archive))
          seen.push((yield* archive.parentless).length)
        }),
      ),
    ),
  ),
})

describe("an engine on SQLite", () => {
  const open: EngineHandle[] = []
  const boot = async (given: Given) => {
    const engine = await started(given)
    open.push(engine.handle)
    return engine
  }
  afterEach(async () => {
    await Promise.all(open.splice(0).map((handle) => handle.stop()))
  })

  it("fills the set before a host's layers, and saves what a store without summaries lacks", async () => {
    const project = emptyProject("archive-start")
    const seed = Effect.gen(function* () {
      const store = yield* Store
      for (const [id, log] of LOGS) yield* store.append(id, log, { after: 0 })
    })
    const first = await boot({ project, routes: probe(Effect.as(seed, "seeded")) })
    expect(await first.get("/api/probe")).toBe("seeded")
    await first.handle.stop()

    const file = new DatabaseSync(join(project, ".orkestra", ".database", "store.sqlite"))
    const saved = () => file.prepare("select key from summaries order by key").all().length
    // As an older release leaves the file.
    file.exec("drop table summaries")
    const seen: number[] = []
    const second = await boot({
      project,
      seams: seenByPeople(seen),
      // Answers once the engine's own first passes have ended the start.
      routes: probe(Effect.flatMap(StartReads, (reads) => Effect.as(reads.ended, "over"))),
    })
    expect(await second.get("/api/traks")).toMatchObject({ archived: 2 })
    expect(await second.get("/api/probe")).toBe("over")
    await Effect.runPromise(until(Effect.sync(() => saved() === ARCHIVED.length)))
    await second.handle.stop()

    await boot({ project, seams: seenByPeople(seen) })
    expect(seen).toEqual([2, 2])
    file.close()
  })
})
