// The whole engine started over and over on one SQLite file whose traks are mostly put away:
// which logs each start opens, counted at the store, what it shows all the same, and that work
// owed at a restart is done once. What fills the archived set, and the shared reads by
// themselves, are `archive-start.test.ts`'s.
//
// **What a host's layers use is imported as a host imports it**, from `@orkestra/engine/…`.

import { TrakListDto } from "@orkestra/shared/dto/trak"
import { Effect, Layer, Schedule, Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { liveTrak, readLog } from "@orkestra/engine/app/archive"
import type { EngineSeams } from "@orkestra/engine/app/layers"
import { Archive, type ArchivedAccess } from "@orkestra/engine/workflow/ports/archive"
import { keepSummary } from "@orkestra/engine/workflow/ports/keep-summary"
import { StartReads } from "@orkestra/engine/workflow/ports/start-reads"
import type { Provider } from "../../src/agent/ports/provider.js"
import { SessionId } from "../../src/agent/types/session.js"
import type { EngineHandle } from "../../src/app/engine-handle.js"
import { sqliteStoresOf } from "../../src/app/layers.js"
import { PublicPeopleLayer } from "../../src/app/people.js"
import { BranchName, CommitSha, WorktreePath } from "../../src/vcs/types/worktree.js"
import { SqliteStoresLayer } from "../../src/workflow/adapters/store-sqlite.js"
import { type Event, Events } from "../../src/workflow/domain/event.js"
import { type GoalEvent, GoalEvents, type GoalSpec } from "../../src/workflow/domain/goal.js"
import { GoalId, type Trak, TrakId, UserId } from "../../src/workflow/domain/trak.js"
import { GoalStore } from "../../src/workflow/ports/goal-store.js"
import { Store } from "../../src/workflow/ports/store.js"
import { emptyProject, type Given, probe, started } from "../support/in-process.js"
import { scriptedAgent, type Turn } from "../support/scripted-agent.js"

const GOAL = GoalId.make("goal-1")
const SESSION = SessionId.make("00000000-0000-4000-8000-000000000009")
const SPEC: GoalSpec = { file: "g", title: "G", line: "l", finished: "done", limits: {} }
const [ANN, BOB] = [UserId.make("gh:1"), UserId.make("gh:2")]
const id = (name: string) => TrakId.make(name)
const decodeList = Schema.decodeUnknownSync(TrakListDto)
type Logs = Readonly<Record<string, readonly Event[]>>

/** A composer's finish at once, approved and put away, with what it hands on. */
const finishedWith = (born: Event, left: { goal: string } | { handOff: readonly [string] }) => [
  born,
  Events.worktreeReady({
    path: WorktreePath.make("/w"),
    branch: BranchName.make("trak/t"),
    base: CommitSha.make("b0"),
  }),
  Events.composerReturned(SESSION, { type: "finished", reason: "done", ...left }),
  Events.humanActed(0, { _tag: "Approve" }),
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

/** Put away, and nothing left to do for any of them. */
const PUT_AWAY: Logs = {
  root: [
    Events.trakCreated("the root", undefined, "manual", false, ANN),
    Events.shareChanged(BOB, "drive"),
    Events.abandoned("no"),
    Events.worktreeRemoved(),
  ],
  child: [childOf(id("root")), Events.abandoned("no"), Events.worktreeRemoved()],
  "of-goal": [
    Events.trakForGoal("for the goal", "smart", GOAL),
    Events.abandoned("no"),
    Events.worktreeRemoved(),
  ],
  proposed: [
    ...finishedWith(Events.trakCreated("it opened a goal"), { goal: "Go faster." }),
    Events.workCommitted(undefined),
    Events.goalOpened(0, GOAL),
    Events.closed(),
    Events.worktreeRemoved(),
  ],
}
/** On the list, with nothing owed: one whose archive failed after its ending among them. */
const LIVE: Logs = {
  live: [Events.trakCreated("still going", undefined, "manual", false, BOB)],
  "goal-live": [Events.trakForGoal("still going for the goal", "smart", GOAL)],
  failed: [
    Events.trakCreated("back on the list", undefined, "manual", false, ANN),
    Events.abandoned("no"),
    Events.worktreeFailed("git refused"),
  ],
}

/** A running goal that opened `traks`, with its turn taken. */
const running = (traks: readonly string[]): readonly GoalEvent[] => [
  GoalEvents.started(SPEC),
  ...traks.map((t) => GoalEvents.trakOpened(`open-${t}`, id(t), t, "smart")),
  GoalEvents.turnEnded(SESSION, 0, undefined),
]

/** Run `work` on the project's file with no engine on it. */
const onFile = <A, E>(project: string, work: Effect.Effect<A, E, Store | GoalStore>): Promise<A> =>
  Effect.runPromise(work.pipe(Effect.provide(SqliteStoresLayer(project)), Effect.scoped))

const seeded = (project: string, logs: Logs, goal: readonly GoalEvent[]) =>
  onFile(
    project,
    Effect.gen(function* () {
      const store = yield* Store
      for (const [name, log] of Object.entries(logs)) {
        yield* store.append(id(name), log, { after: 0 })
      }
      yield* (yield* GoalStore).append(GOAL, goal, { after: 0 })
    }),
  )

/** The engine's own stores, each read of a trak's log noted, and the forge sweep held on `held`. */
const countedStores =
  (reads: TrakId[], held: Promise<void>): EngineSeams["stores"] =>
  (cwd, _lib, proc) => {
    let lists = 0
    const counted = Layer.effect(
      Store,
      Effect.map(Store, (inner) => ({
        ...inner,
        events: (trak: TrakId) =>
          Effect.suspend(() => {
            reads.push(trak)
            return inner.events(trak)
          }),
      })),
    )
    // The reconcile pass lists the goals first, before the engine answers; the sweep's first
    // pass lists them next, once it has read every trak.
    const holding = Layer.effect(
      GoalStore,
      Effect.map(GoalStore, (inner) => ({
        ...inner,
        list: () =>
          Effect.suspend(() => {
            lists += 1
            return lists === 2
              ? Effect.zipRight(
                  Effect.promise(() => held),
                  inner.list(),
                )
              : inner.list()
          }),
      })),
    )
    return Layer.merge(counted, holding).pipe(Layer.provideMerge(sqliteStoresOf(cwd, proc)))
  }

/** Who a trak is owned by and shared with and its first link up, off its log. */
const accessOf = (trak: Trak): ArchivedAccess => ({
  owner: trak.owner,
  shares: trak.shares,
  above: trak.goal === undefined ? trak.parent && { trak: trak.parent.id } : { goal: trak.goal },
})

/** A host's `people`, which learns who may see every trak as it is built. */
const hostPeople = (known: Map<TrakId, ArchivedAccess | undefined>): EngineSeams["people"] =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const archive = yield* Archive
      for (const trak of yield* (yield* Store).list()) {
        const live = yield* liveTrak(trak)
        known.set(trak, live === undefined ? yield* archive.access(trak) : accessOf(live.trak))
      }
    }).pipe(Effect.orDie),
  ).pipe(Layer.provideMerge(PublicPeopleLayer))

const open: EngineHandle[] = []
const boot = async (given: Given) => {
  const engine = await started(given)
  open.push(engine.handle)
  return engine
}
afterEach(async () => {
  await Promise.all(open.splice(0).map((handle) => handle.stop()))
})

const until = <E, R>(asked: Effect.Effect<boolean, E, R>) =>
  Effect.repeat(asked, { until: (yes) => yes, schedule: Schedule.spaced("2 millis") }).pipe(
    Effect.timeout("10 seconds"),
  )

const savedCount = (count: number) =>
  Effect.gen(function* () {
    return (yield* (yield* Store).summaries()).length === count
  })

/** One start: what its surfaces answer before its first passes have ended, and what it read. */
const startAndList = async (project: string) => {
  const reads: TrakId[] = []
  const known = new Map<TrakId, ArchivedAccess | undefined>()
  const held = Promise.withResolvers<void>()
  const engine = await boot({
    project,
    seams: () => ({ stores: countedStores(reads, held.promise), people: hostPeople(known) }),
    routes: probe(
      Effect.gen(function* () {
        yield* (yield* StartReads).ended
        yield* until(savedCount(Object.keys(PUT_AWAY).length))
        return "over"
      }),
    ),
  })
  const list = decodeList(await engine.get("/api/traks"))
  const search = await engine.get("/api/traks/archived?q=o")
  const during = reads.toSorted()
  const root = await engine.get("/api/traks/root")
  held.resolve()
  expect(await engine.get("/api/probe")).toBe("over")
  await engine.handle.stop()
  return {
    during,
    shown: {
      rows: list.traks.map((t) => t.id).toSorted(),
      archived: list.archived,
      search,
      known,
      root,
    },
  }
}

/** Another engine copy's archive of `live`, written past this engine, and what its news owes. */
const followingAnArchive = (project: string): EngineSeams["watch"] =>
  Effect.gen(function* () {
    const trak = id("live")
    expect(yield* liveTrak(trak)).toBeDefined()
    const archive = [Events.abandoned("no"), Events.worktreeRemoved()]
    const elsewhere = Effect.flatMap(Store, (store) => store.append(trak, archive, { after: 1 }))
    yield* Effect.promise(() => onFile(project, elsewhere))
    yield* (yield* StartReads).drop(trak)
    yield* readLog(trak)
    yield* keepSummary(yield* Store, trak)
  }).pipe(Effect.catchTag("StoreUndecodable", Effect.die))

describe("an engine started on a store of archived traks", () => {
  it("opens none of their logs and each other's once, and shows what a start that read every log did", async () => {
    const project = emptyProject("archive-engine")
    // No summaries, as a store an older release wrote has none.
    await seeded(project, { ...PUT_AWAY, ...LIVE }, [
      ...running(["of-goal", "goal-live"]),
      GoalEvents.trakDropped(undefined, id("of-goal"), "x"),
    ])
    const live = Object.keys(LIVE).toSorted()

    const first = await startAndList(project)
    expect(first.during).toEqual([...Object.keys(PUT_AWAY), ...live].toSorted())
    expect(first.shown.rows).toEqual(live)
    expect(first.shown.archived).toBe(3)
    expect(first.shown.known.get(id("root"))).toMatchObject({
      owner: ANN,
      shares: new Map([[BOB, "drive"]]),
    })
    expect(first.shown.known.get(id("child"))?.above).toEqual({ trak: "root" })
    expect(first.shown.known.get(id("of-goal"))?.above).toEqual({ goal: GOAL })
    expect(first.shown.known.get(id("goal-live"))?.above).toEqual({ goal: GOAL })
    expect(first.shown.root).toMatchObject({
      log: [
        { _tag: "TrakCreated" },
        { _tag: "ShareChanged" },
        { _tag: "Abandoned" },
        { _tag: "WorktreeRemoved" },
      ],
    })

    const second = await startAndList(project)
    expect(second.during).toEqual(live)
    expect(second.shown).toEqual(first.shown)
  })

  it("lets a host's watch take in an archive another engine copy made", async () => {
    const project = emptyProject("archive-watch")
    await seeded(project, LIVE, running([]))
    const engine = await boot({
      project,
      seams: () => ({
        watch: followingAnArchive(project),
      }),
    })
    expect(decodeList(await engine.get("/api/traks"))).toMatchObject({ archived: 1 })
    await engine.handle.stop()
    expect(await onFile(project, savedCount(1))).toBe(true)
  })
})

/** Enough that saving them one after another outlasts the requests made meanwhile. */
const MANY = Array.from({ length: 40 }, (_, i) => `old-${String(i)}`)

/** The engine's own stores, each read of a log and each finished save noted. */
const notedStores =
  (reads: TrakId[], saves: TrakId[]): EngineSeams["stores"] =>
  (cwd, _lib, proc) =>
    Layer.effect(
      Store,
      Effect.map(Store, (inner) => ({
        ...inner,
        events: (trak: TrakId) => {
          reads.push(trak)
          return inner.events(trak)
        },
        saveSummary: (...args: Parameters<typeof inner.saveSummary>) =>
          Effect.tap(inner.saveSummary(...args), () => Effect.sync(() => saves.push(args[0]))),
      })),
    ).pipe(Layer.provideMerge(sqliteStoresOf(cwd, proc)))

/** A store of `MANY` archived traks with no summaries. */
const firstStart = async (name: string) => {
  const project = emptyProject(name)
  const putAway = [Events.trakCreated("old"), Events.abandoned("no"), Events.worktreeRemoved()]
  await seeded(project, Object.fromEntries(MANY.map((t) => [t, putAway])), running([]))
  return project
}

/** An engine on it, with what it reads and saves. */
const noted = async (project: string) => {
  const [reads, saves]: [TrakId[], TrakId[]] = [[], []]
  const engine = await boot({ project, seams: () => ({ stores: notedStores(reads, saves) }) })
  return { engine, reads, saves }
}

describe("the saves of a first start", () => {
  it("begin after the engine is ready and has answered its first list", async () => {
    const { engine, saves } = await noted(await firstStart("archive-ready"))
    expect(saves).toEqual([])
    expect(decodeList(await engine.get("/api/traks"))).toMatchObject({ archived: MANY.length })
    expect(saves).toEqual([])
  })

  it("leave room for a request, and end part way at a stop, for the next start to go on", async () => {
    const project = await firstStart("archive-stopped")
    const { engine, saves } = await noted(project)
    await Effect.runPromise(until(Effect.sync(() => saves.length > 0)))
    expect(decodeList(await engine.get("/api/traks"))).toMatchObject({ archived: MANY.length })
    expect(saves.length).toBeLessThan(MANY.length)
    await engine.handle.stop()
    const saved = [...saves]
    expect(saved.length).toBeLessThan(MANY.length)
    expect(await onFile(project, savedCount(saved.length))).toBe(true)

    const next = await noted(project)
    const left = MANY.filter((t) => !saved.includes(id(t)))
    expect(next.reads.toSorted()).toEqual(left.toSorted())
    expect(decodeList(await next.engine.get("/api/traks"))).toMatchObject({
      archived: MANY.length,
    })
  })
})

const TALKS = "And the config file?"
/** Work a stopped engine left: a conversation, and what three archived traks owe a goal. */
const OWING: Logs = {
  talking: [
    Events.trakCreated("still going"),
    Events.worktreeFailed("no git"),
    Events.composerAsked("m1", TALKS),
  ],
  proposing: [
    ...finishedWith(Events.trakCreated("look into it"), { goal: "Go faster." }),
    Events.workCommitted(undefined),
    Events.closed(),
    Events.worktreeRemoved(),
  ],
  handing: [
    ...finishedWith(Events.trakForGoal("one of two", "smart", GOAL), { handOff: ["fix it"] }),
    Events.handedToGoal(0),
    Events.workCommitted(undefined),
    Events.worktreeRemoved(),
  ],
  ended: [
    Events.trakForGoal("the other", "smart", GOAL),
    Events.abandoned("no"),
    Events.worktreeRemoved(),
  ],
}

const answering = (label: string, when: string): Turn => ({
  label,
  when: (r) => r.prompt.includes(when),
  reply: "Read.",
  repeatable: true,
})

/** What the logs say was done for `OWING`, and whether nothing is left to do. */
const done = Effect.gen(function* () {
  const goals = yield* GoalStore
  const filed = (yield* goals.events(GOAL)).map((e) => e._tag)
  const count = (tag: GoalEvent["_tag"]) => filed.filter((t) => t === tag).length
  const talked = (yield* (yield* Store).events(id("talking"))).map((e) => e._tag)
  return {
    opened: (yield* goals.list()).length - 1,
    recorded: (yield* (yield* Store).events(id("proposing"))).filter((e) => e._tag === "GoalOpened")
      .length,
    handedOff: count("TrakHandedOff"),
    woke: count("TrakWoke"),
    dropped: count("TrakDropped"),
    conversed: talked.filter((t) => t === "ComposerConversed").length,
  }
})

/** Whether every turn `OWING` leads to has ended: the goal's second, and the opened goal's first. */
const turnsOver = Effect.gen(function* () {
  const goals = yield* GoalStore
  const logs = yield* Effect.forEach(yield* goals.list(), (goal) => goals.events(goal))
  const ended = logs.flat().filter((e) => e._tag === "GoalTurnEnded").length
  return ended >= 3 && (yield* done).conversed > 0
})

/** Start the engine, wait for that, and answer what the logs say was done. */
const startAndSettle = async (project: string, agent: Layer.Layer<Provider>) => {
  const engine = await boot({
    project,
    seams: () => ({ provider: () => agent }),
    routes: probe(
      Effect.gen(function* () {
        yield* (yield* StartReads).ended
        yield* until(turnsOver)
        return yield* done
      }),
    ),
  })
  const answer = await engine.get("/api/probe")
  await engine.handle.stop()
  return answer
}

describe("work an archived trak still owes, at a start from its summary", () => {
  it("is done once, as a waiting conversation is, however often the engine starts", async () => {
    const project = emptyProject("archive-owing")
    await seeded(project, OWING, running(["handing", "ended"]))
    await onFile(
      project,
      Effect.flatMap(Store, (store) =>
        Effect.forEach(["proposing", "handing", "ended"], (t) => keepSummary(store, id(t))),
      ),
    )
    expect(await onFile(project, savedCount(3))).toBe(true)
    const agent = await Effect.runPromise(
      scriptedAgent([
        answering("conversation", TALKS),
        answering("drafting", "# A goal, asked for in a sentence"),
        answering("woken", "fix it"),
      ]),
    )
    const once = { opened: 1, recorded: 1, handedOff: 1, woke: 1, dropped: 1, conversed: 1 }
    expect(await startAndSettle(project, agent.layer)).toEqual(once)
    expect(await startAndSettle(project, agent.layer)).toEqual(once)
    expect(await startAndSettle(project, agent.layer)).toEqual(once)
    const { matched } = await Effect.runPromise(agent.log)
    expect(matched.toSorted()).toEqual(["conversation", "drafting", "woken"])
  })
})
