// Sharing a root trak or goal with a second person, through the routes: the owner's share
// routes and their refusals, the level gate splitting a chat from every other press, `by`
// on what a press writes, who a message steered into a running turn names, and an engine
// that serves one person drawing none of it.

import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Deferred, Effect, Schedule, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { toWeb, type HttpServerResponse } from "@effect/platform/HttpServerResponse"
import { RefusalDto } from "@orkestra/shared/dto/common"
import { GoalListDto } from "@orkestra/shared/dto/goals"
import { TrakAccessDto, TrakDetailDto } from "@orkestra/shared/dto/trak"
import { SessionId } from "../../src/agent/types/session.js"
import { USER_HEADER } from "../../src/app/access.js"
import { Drives } from "../../src/app/drive.js"
import { GoalDrives } from "../../src/app/goal-drives.js"
import { goalRoutes, startGoal } from "../../src/app/goals.js"
import { People, type PeopleShape, type Person, sharedLevel } from "../../src/app/people.js"
import { actionRoutes } from "../../src/app/routes/actions.js"
import { mergeRoutes } from "../../src/app/routes/merge.js"
import { settingRoutes } from "../../src/app/routes/settings.js"
import { goalShareRoutes, shareRoutes } from "../../src/app/routes/share.js"
import { trakRoutes } from "../../src/app/routes/trak.js"
import { Event, Events } from "../../src/workflow/domain/event.js"
import {
  GoalEvents,
  type GoalSpec,
  replayGoal,
  subgoalSpec,
} from "../../src/workflow/domain/goal.js"
import { Actions } from "../../src/workflow/domain/human-action.js"
import { proposal } from "../../src/workflow/domain/outputs/proposal.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { GoalId, TrakId, UserId } from "../../src/workflow/domain/trak.js"
import { GoalStore } from "../../src/workflow/ports/goal-store.js"
import { Store } from "../../src/workflow/ports/store.js"
import { advance } from "../../src/workflow/runtime.js"
import { BranchName, CommitSha, WorktreePath } from "../../src/vcs/index.js"
import { composer, runFlow, runFlowWithAgentLog, step } from "../support/flow.js"
import { gated, mount } from "../support/http.js"
import { library } from "../support/library.js"
import { idle } from "../support/scenario.js"
import {
  type AgentLog,
  hangsOn,
  onPrompt,
  onPromptAfter,
  reply,
  type Turn,
} from "../support/scripted-agent.js"
import { seedLog } from "../support/seed.js"

const { call } = mount(
  actionRoutes,
  shareRoutes,
  goalShareRoutes,
  settingRoutes,
  mergeRoutes,
  trakRoutes,
  goalRoutes,
)

const ALICE = UserId.make("gh:1")
const BOB = UserId.make("gh:2")
const CAROL = UserId.make("gh:3")

const LISTED: readonly Person[] = [
  { user: ALICE, login: "alice", name: "Alice Ames" },
  { user: BOB, login: "bob", name: "Bob Burns" },
]

const sid = SessionId.make("00000000-0000-4000-8000-000000000001")

/** Alice's trak, mid-turn at its one step: a chat is held, and an approval has no gate. */
const aliceMidTurn = [
  Events.trakCreated("d", undefined, "manual", false, ALICE),
  Events.worktreeReady({
    path: WorktreePath.make("/tmp/wt"),
    branch: BranchName.make("trak/t"),
    base: CommitSha.make("base000"),
  }),
  Events.composerReturned(
    sid,
    proposal("Add a flag", [{ agent: "plan", instruction: "Produce the plan." }]),
  ),
  Events.humanActed(0, Actions.approve()),
  Events.conditionsMet(0, []),
]

/** The same trak at its plan gate, before the approval that started the step. */
const aliceAtPlan = aliceMidTurn.slice(0, 3)

/**
 * A host of two: Alice and Bob, each seeing what they own or were let into — the rule the
 * engine hands a host as `sharedLevel`.
 */
const twoUsers = Effect.gen(function* () {
  const base = yield* People
  const reads = yield* Effect.context<Store | GoalStore>()
  const hosted: PeopleShape = {
    ...base,
    levels: (viewer) =>
      Effect.succeed((item) => sharedLevel(viewer, item).pipe(Effect.provide(reads), Effect.orDie)),
    people: () => Effect.succeed(LISTED),
  }
  return hosted
})

/** `body` with the host of two in place of the one person `pnpm serve` serves. */
const hosted = <A, E, R>(body: Effect.Effect<A, E, R>) =>
  Effect.flatMap(twoUsers, (people) => Effect.provideService(body, People, people))

const request = (user: UserId | undefined, method: string, path: string, body?: unknown) =>
  call(
    new Request(`http://localhost/api/${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(user === undefined ? {} : { [USER_HEADER]: user }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  )

const jsonOf = (response: HttpServerResponse) =>
  Effect.promise(async (): Promise<unknown> => JSON.parse(await toWeb(response).text()))

const refusalOf = (response: HttpServerResponse) =>
  Effect.map(jsonOf(response), Schema.decodeUnknownSync(RefusalDto))

const accessOf = (user: UserId | undefined, path: string) =>
  Effect.flatMap(request(user, "GET", `${path}/access`), (r) =>
    Effect.map(jsonOf(r), Schema.decodeUnknownSync(TrakAccessDto)),
  )

const share = (user: UserId, path: string, to: string, whom: UserId = BOB) =>
  request(user, "POST", `${path}/share`, { user: whom, to })

const chat = (user: UserId, id: TrakId) =>
  request(user, "POST", `traks/${id}/act`, { action: "chat", message: "why this way?" })

const approve = (user: UserId, id: TrakId) =>
  Effect.flatMap(gated(id, { action: "approve" }), (body) =>
    request(user, "POST", `traks/${id}/act`, body),
  )

const answer = (user: UserId, id: TrakId) =>
  Effect.flatMap(gated(id, { action: "answer", answers: ["yes"] }), (body) =>
    request(user, "POST", `traks/${id}/act`, body),
  )

/** The level each `ShareChanged` on `log` set, in order. */
const sharesOn = (log: readonly Event[]) =>
  log.flatMap((e) => (e._tag === "ShareChanged" ? [e.to] : []))

/** `log` as a restart reads it: through the log's own encoding. */
const throughEncoding = (log: readonly Event[]) => {
  const written: unknown = JSON.parse(JSON.stringify(log.map((e) => Schema.encodeSync(Event)(e))))
  return Schema.decodeUnknownSync(Schema.Array(Event))(written)
}

/** The last event on `log` with the tag `tag`. */
const lastTagged = (log: readonly Event[], tag: Event["_tag"]) =>
  log.findLast((e) => e._tag === tag)

describe("sharing a root trak", () => {
  it("puts each change on the root's log, and the shares read back from it", async () => {
    await runFlow([], (id) =>
      hosted(
        Effect.gen(function* () {
          const store = yield* Store
          yield* seedLog(store, id, aliceMidTurn)
          for (const to of ["watch", "ask", "drive", "none"]) {
            expect((yield* share(ALICE, `traks/${id}`, to)).status).toBe(204)
          }
          expect(sharesOn(yield* store.events(id))).toEqual(["watch", "ask", "drive", "none"])
          // A restart reads the log again: the same events, through their encoding.
          const read = replayHistory(id, throughEncoding(yield* store.events(id)))
          expect(read.shares.size).toBe(0)
          expect(read.shared).toBe(true)
        }),
      ),
    )
  })

  it("answers who is in, the org's others to the owner alone", async () => {
    await runFlow([], (id) =>
      hosted(
        Effect.gen(function* () {
          yield* seedLog(yield* Store, id, aliceMidTurn)
          expect(yield* accessOf(ALICE, `traks/${id}`)).toEqual({
            level: "owner",
            user: ALICE,
            people: [{ user: ALICE, login: "alice", name: "Alice Ames", level: "owner" }],
            members: [{ user: BOB, login: "bob", name: "Bob Burns" }],
          })
          // Bob sees nothing he was not let into: the 404 of a missing trak.
          expect((yield* request(BOB, "GET", `traks/${id}`)).status).toBe(404)
          yield* share(ALICE, `traks/${id}`, "ask")
          expect(yield* accessOf(BOB, `traks/${id}`)).toEqual({
            level: "ask",
            user: BOB,
            people: [
              { user: ALICE, login: "alice", name: "Alice Ames", level: "owner" },
              { user: BOB, login: "bob", name: "Bob Burns", level: "ask" },
            ],
            members: [],
          })
        }),
      ),
    )
  })
})

describe("the level gate", () => {
  // At the plan gate rather than mid-turn: off a gate an approval names no gate the trak
  // stands at, and is refused for that before its level is asked.
  it("at watch reads, and refuses a chat and an approval", async () => {
    await runFlow([], (id) =>
      hosted(
        Effect.gen(function* () {
          yield* seedLog(yield* Store, id, aliceAtPlan)
          yield* share(ALICE, `traks/${id}`, "watch")
          expect((yield* request(BOB, "GET", `traks/${id}`)).status).toBe(200)
          const chatted = yield* chat(BOB, id)
          expect(chatted.status).toBe(403)
          expect(yield* refusalOf(chatted)).toMatchObject({ _tag: "BelowLevel", needed: "ask" })
          const approved = yield* approve(BOB, id)
          expect(approved.status).toBe(403)
          expect(yield* refusalOf(approved)).toMatchObject({ _tag: "BelowLevel", needed: "drive" })
          expect((yield* request(BOB, "POST", `traks/${id}/mode`, { mode: "auto" })).status).toBe(
            403,
          )
        }),
      ),
    )
  })

  it("at ask chats, and refuses an approval and an answer", async () => {
    await runFlow([], (id) =>
      hosted(
        Effect.gen(function* () {
          const store = yield* Store
          // The presses at the plan gate, where the gate they name stands, so what refuses
          // them is the level; then mid-turn, where a chat is held.
          yield* seedLog(store, id, aliceAtPlan)
          yield* share(ALICE, `traks/${id}`, "ask")
          for (const pressed of [approve(BOB, id), answer(BOB, id)]) {
            const refused = yield* pressed
            expect(refused.status).toBe(403)
            expect(yield* refusalOf(refused)).toMatchObject({ needed: "drive" })
          }
          yield* seedLog(store, id, aliceMidTurn.slice(aliceAtPlan.length))
          expect((yield* chat(BOB, id)).status).toBe(202)
          const waiting = lastTagged(yield* store.events(id), "MessageWaiting")
          expect(waiting).toMatchObject({ by: BOB })
          // The conversation names him after a reload.
          const detail = Schema.decodeUnknownSync(TrakDetailDto)(
            yield* jsonOf(yield* request(ALICE, "GET", `traks/${id}`)),
          )
          expect(detail.speakers).toEqual({
            owner: ALICE,
            people: [
              { user: ALICE, login: "alice", name: "Alice Ames" },
              { user: BOB, login: "bob", name: "Bob Burns" },
            ],
          })
        }),
      ),
    )
  })

  it("at drive approves, changes mode, stops and merges, and refuses a share", async () => {
    await runFlow([], (id) =>
      hosted(
        Effect.gen(function* () {
          yield* seedLog(yield* Store, id, aliceMidTurn)
          yield* share(ALICE, `traks/${id}`, "drive")
          // Past the gate: what answers now is where the trak stands, not who pressed.
          expect((yield* approve(BOB, id)).status).toBe(409)
          expect((yield* request(BOB, "POST", `traks/${id}/mode`, { mode: "auto" })).status).toBe(
            204,
          )
          expect((yield* request(BOB, "POST", `traks/${id}/merge`, {})).status).not.toBe(403)
          const shared = yield* share(BOB, `traks/${id}`, "drive", ALICE)
          expect(shared.status).toBe(403)
          expect(yield* refusalOf(shared)).toMatchObject({ needed: "owner" })
        }),
      ),
    )
  })

  it("puts `by` on an approval", async () => {
    await runFlow([], (id) =>
      hosted(
        Effect.gen(function* () {
          const store = yield* Store
          // Parked at the proposal gate, Alice's.
          yield* seedLog(store, id, aliceAtPlan)
          yield* share(ALICE, `traks/${id}`, "drive")
          // Only what the press appended is read, once the drive it forked has stopped.
          expect((yield* approve(BOB, id)).status).toBe(202)
          yield* idle(id)
          const acted = lastTagged(yield* store.events(id), "HumanActed")
          expect(acted).toMatchObject({ by: BOB })
        }),
      ),
    )
  })
})

describe("the share routes' refusals", () => {
  it("refuse a child, naming its root", async () => {
    await runFlow([], (id) =>
      hosted(
        Effect.gen(function* () {
          const store = yield* Store
          yield* seedLog(store, id, aliceMidTurn)
          const child = TrakId.make(`${id}-child`)
          yield* seedLog(store, child, [
            Schema.decodeUnknownSync(Event)({
              _tag: "TrakCreated",
              description: "a piece",
              parent: { id, step: 0, child: 0, depth: 1 },
              owner: ALICE,
            }),
          ])
          const refused = yield* share(ALICE, `traks/${child}`, "watch")
          expect(refused.status).toBe(422)
          const refusal = yield* refusalOf(refused)
          expect(refusal).toMatchObject({ _tag: "ShareRefused" })
          expect(refusal._tag === "ShareRefused" ? refusal.reason : "").toContain(id)
          // And the child takes its root's people.
          yield* share(ALICE, `traks/${id}`, "watch")
          expect(yield* accessOf(BOB, `traks/${child}`)).toMatchObject({
            level: "watch",
            root: { trak: id },
          })
        }),
      ),
    )
  })

  it("refuse the owner naming themselves, and a person the host does not list", async () => {
    await runFlow([], (id) =>
      hosted(
        Effect.gen(function* () {
          const store = yield* Store
          yield* seedLog(store, id, aliceMidTurn)
          const before = (yield* store.events(id)).length
          for (const whom of [ALICE, CAROL]) {
            const refused = yield* share(ALICE, `traks/${id}`, "ask", whom)
            expect(refused.status).toBe(422)
            expect(yield* refusalOf(refused)).toMatchObject({ _tag: "ShareRefused" })
          }
          expect((yield* store.events(id)).length).toBe(before)
        }),
      ),
    )
  })

  it("refuse a goal's trak, naming the goal, whose share reaches every trak under it", async () => {
    await runFlow([], (id) =>
      hosted(
        Effect.gen(function* () {
          const goal = GoalId.make("ship-it")
          yield* seedLog(yield* GoalStore, goal, [
            GoalEvents.asked("Ship it", ["manual"], undefined, ALICE),
          ])
          yield* seedLog(yield* Store, id, [
            Events.trakForGoal("a piece", "manual", goal, undefined, false, undefined, ALICE),
          ])
          const refused = yield* share(ALICE, `traks/${id}`, "ask")
          expect(refused.status).toBe(422)
          const refusal = yield* refusalOf(refused)
          expect(refusal._tag === "ShareRefused" ? refusal.reason : "").toContain(goal)

          expect((yield* share(ALICE, `goals/${goal}`, "ask")).status).toBe(204)
          expect(yield* accessOf(BOB, `traks/${id}`)).toMatchObject({
            level: "ask",
            root: { goal },
          })
          expect(yield* accessOf(BOB, `goals/${goal}`)).toMatchObject({ level: "ask" })
          expect((yield* chat(BOB, id)).status).not.toBe(403)
        }),
      ),
    )
  })
})

/** Each goal the list answers `user`, by id: their level on it, and when it began waiting. */
const listed = (user: UserId | undefined) =>
  Effect.gen(function* () {
    const response = yield* request(user, "GET", "goals")
    const { goals } = Schema.decodeUnknownSync(GoalListDto)(yield* jsonOf(response))
    return new Map(goals.map((g) => [g.id, { level: g.level, since: g.waitingSince }]))
  })

describe("the goal list", () => {
  const goal = GoalId.make("ship-it")
  const sub = GoalId.make("ship-it-part")
  const log = [
    GoalEvents.started({ file: "g", title: "G", line: "l", finished: "done", limits: {} }, ALICE),
    GoalEvents.subgoalOpened("c1", sub, "Part"),
    { ...GoalEvents.turnEnded(sid, 0, undefined), at: 2000 },
    GoalEvents.shareChanged(BOB, "ask"),
  ]
  const part = [
    GoalEvents.started(
      subgoalSpec({ title: "Part", line: "l", finished: "done" }, undefined),
      ALICE,
      { parent: goal, call: "c1" },
    ),
    { ...GoalEvents.turnEnded(sid, 0, undefined), at: 3000 },
  ]
  const seeded = Effect.gen(function* () {
    const goals = yield* GoalStore
    yield* seedLog(goals, goal, log)
    yield* seedLog(goals, sub, part)
  })

  it("carries each viewer's own level, and leaves out a goal they cannot see", async () => {
    await runFlow([], () =>
      hosted(
        Effect.gen(function* () {
          yield* seeded
          expect((yield* listed(ALICE)).get(goal)?.level).toBe("owner")
          expect((yield* listed(BOB)).get(goal)?.level).toBe("ask")
          expect((yield* listed(BOB)).get(sub)?.level).toBe("ask")
          expect(yield* listed(CAROL)).toEqual(new Map())
        }),
      ),
    )
  })

  it("carries when each goal began waiting, a sub-goal's its own", async () => {
    await runFlow([], () =>
      hosted(
        Effect.gen(function* () {
          yield* seeded
          const rows = yield* listed(ALICE)
          expect(rows.get(goal)).toEqual({ level: "owner", since: undefined })
          expect(rows.get(sub)?.since).toBe(3000)
        }),
      ),
    )
  })
})

describe("an engine that serves one person", () => {
  it("answers nobody to share with and no speakers", async () => {
    await runFlow([], (id) =>
      Effect.gen(function* () {
        yield* seedLog(yield* Store, id, aliceMidTurn)
        expect(yield* accessOf(undefined, `traks/${id}`)).toEqual({
          level: "owner",
          people: [],
          members: [],
        })
        const detail = Schema.decodeUnknownSync(TrakDetailDto)(
          yield* jsonOf(yield* request(undefined, "GET", `traks/${id}`)),
        )
        expect(detail.speakers).toBeUndefined()
      }),
    )
  })
})

// -- who a message names ------------------------------------------------------

const SAID = "Keep --json working as an alias."

/**
 * The login a prompt names Bob by. The scripted host answers no logins, so each writer is
 * named by their host user id — `loginOf`'s fallback — on whichever path the message takes:
 * steered by the press that sent it, or handed to the turn as it starts.
 */
const BOB_LOGIN = "gh:2"

/** A step's turn, held until `release` and taking what is steered into it. */
const hearing = (release: Deferred.Deferred<void>): Turn => ({
  ...step(1, "work", reply.artifact("Added --format")),
  until: Deferred.await(release),
  hears: true,
})

/** Alice's trak `id`, born of `born` and approved, with the step's hearing turn running. */
const runningFor = (id: TrakId, born: Event) =>
  Effect.gen(function* () {
    yield* advance(id, born)
    yield* (yield* Drives).start(id, () => Events.humanActed(0, Actions.approve()))
    const store = yield* Store
    yield* store.events(id).pipe(
      Effect.map((log) => replayHistory(id, log).state._tag),
      Effect.repeat({
        until: (tag) => tag === "AgentWorking",
        schedule: Schedule.spaced("1 millis"),
      }),
      Effect.timeout("20 seconds"),
      Effect.orDie,
    )
  })

const isSaid = (e: {
  readonly _tag: string
}): e is { readonly _tag: "Said"; readonly text: string } => e._tag === "Said"

/** What the turns of trak `id` were steered, as each heard it. */
const heardOn = (id: TrakId) =>
  Effect.flatMap(Store, (store) =>
    Effect.map(store.transcript(id), (lines) => lines.filter(isSaid).map((l) => l.text)),
  )

/** The `Said` lines on trak `id`'s transcript. */
const saidOn = (id: TrakId) =>
  Effect.flatMap(Store, (store) =>
    Effect.map(store.transcript(id), (lines) => lines.filter(isSaid)),
  )

/** What the composer turns of goal `id` were steered, as each heard it. */
const goalHeard = (id: GoalId) =>
  Effect.flatMap(GoalStore, (store) =>
    Effect.map(store.transcript(id), (lines) => lines.filter(isSaid).map((l) => l.text)),
  )

/** One goal tool call, as Alice's turn makes it through `orkestra goal-tools`. */
const tool = (goal: GoalId, name: string, args: unknown) =>
  request(ALICE, "POST", `goals/${goal}/tools/${name}`, { call: `${name}-1`, arguments: args })

const goalAt = (id: GoalId, done: (tag: string) => boolean) =>
  Effect.flatMap(GoalStore, (store) => store.events(id)).pipe(
    Effect.map((log) => replayGoal(id, log)?.state._tag ?? ""),
    Effect.repeat({ until: done, schedule: Schedule.spaced("1 millis") }),
    Effect.timeout("20 seconds"),
    Effect.orDie,
  )

/** Wait until a composer turn of goal `id` is running — it runs on the worker, not here. */
const untilRunning = (id: GoalId) =>
  Effect.flatMap(GoalDrives, (drives) => drives.running(id)).pipe(
    Effect.repeat({ until: (running) => running, schedule: Schedule.spaced("1 millis") }),
    Effect.timeout("20 seconds"),
    Effect.orDie,
  )
const watching = (tag: string) => tag === "Watching"

/** The request the agent was sent whose prompt carries `text`, once one has been. */
const askedWith = (agentLog: Effect.Effect<AgentLog>, text: string) => {
  const asked = Effect.map(agentLog, (log) => log.requests.find((r) => r.prompt.includes(text)))
  return asked.pipe(
    Effect.repeat({ until: (r) => r !== undefined, schedule: Schedule.spaced("1 millis") }),
    Effect.timeout("20 seconds"),
    Effect.orDie,
    Effect.zipRight(asked),
  )
}

const SPEC: GoalSpec = { file: "g", title: "G", line: "l", finished: "done", limits: {} }

/** What a goal's first composer turn is asked, once it has a file. */
const STARTED = /Open the traks you are confident in/

const goalLib = () => library({ root: mkdtempSync(join(tmpdir(), "orkestra-voices-")) })

describe("a message steered into a running turn", () => {
  it("starts with its writer's login once the root has been shared", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog([composer("work"), hearing(release)], (id, agentLog) =>
      hosted(
        Effect.gen(function* () {
          yield* runningFor(id, Events.trakCreated("d", undefined, "manual", false, ALICE))
          expect((yield* share(ALICE, `traks/${id}`, "ask")).status).toBe(204)
          expect(
            (yield* request(BOB, "POST", `traks/${id}/act`, { action: "chat", message: SAID }))
              .status,
          ).toBe(202)
          yield* Deferred.succeed(release, undefined)
          yield* idle(id)
          const { steered } = yield* agentLog
          expect(steered).toHaveLength(1)
          expect(steered[0]).toMatch(new RegExp(`^@${BOB_LOGIN}: ${SAID}`))
          // The transcript keeps what Bob wrote, and that he wrote it, not the framing.
          expect(yield* saidOn(id)).toStrictEqual([
            expect.objectContaining({ text: SAID, by: BOB }),
          ])
        }),
      ),
    )
  })

  it("stays the bare message on a root never shared", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    await runFlow([composer("work"), hearing(release)], (id) =>
      hosted(
        Effect.gen(function* () {
          yield* runningFor(id, Events.trakCreated("d", undefined, "manual", false, ALICE))
          expect(
            (yield* request(ALICE, "POST", `traks/${id}/act`, { action: "chat", message: SAID }))
              .status,
          ).toBe(202)
          yield* Deferred.succeed(release, undefined)
          yield* idle(id)
          expect(yield* heardOn(id)).toEqual([SAID])
          const said = yield* saidOn(id)
          expect(said).toHaveLength(1)
          expect(said[0]).not.toHaveProperty("by")
        }),
      ),
    )
  })

  it("on a shared goal starts with its writer's login", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    await runFlow(
      [{ ...onPromptAfter(STARTED, Deferred.await(release), "Planned."), hears: true }],
      () =>
        hosted(
          Effect.gen(function* () {
            const goal = yield* startGoal("g", GoalEvents.started(SPEC, ALICE)).pipe(Effect.orDie)
            expect((yield* share(ALICE, `goals/${goal}`, "ask")).status).toBe(204)
            yield* untilRunning(goal)
            const said = { _tag: "Chat", message: SAID }
            expect((yield* request(BOB, "POST", `goals/${goal}/act`, said)).status).toBe(202)
            yield* Deferred.succeed(release, undefined)
            yield* goalAt(goal, watching)
            const heard = yield* goalHeard(goal)
            expect(heard).toHaveLength(1)
            expect(heard[0]).toMatch(new RegExp(`^@${BOB_LOGIN}: ${SAID}`))
          }),
        ),
      goalLib(),
    )
  })

  it("on a goal never shared stays the bare message", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    await runFlow(
      [{ ...onPromptAfter(STARTED, Deferred.await(release), "Planned."), hears: true }],
      () =>
        hosted(
          Effect.gen(function* () {
            const goal = yield* startGoal("g", GoalEvents.started(SPEC, ALICE)).pipe(Effect.orDie)
            yield* untilRunning(goal)
            const said = { _tag: "Chat", message: SAID }
            expect((yield* request(ALICE, "POST", `goals/${goal}/act`, said)).status).toBe(202)
            yield* Deferred.succeed(release, undefined)
            yield* goalAt(goal, watching)
            expect(yield* goalHeard(goal)).toEqual([SAID])
          }),
        ),
      goalLib(),
    )
  })
})

describe("a message a goal's composer sends", () => {
  it("through `message_trak` names no person, on a shared goal", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    const goal = GoalId.make("shared-goal")
    await runFlow([composer("work"), hearing(release), hangsOn(STARTED)], (id) =>
      hosted(
        Effect.gen(function* () {
          yield* seedLog(yield* GoalStore, goal, [
            GoalEvents.started(SPEC, ALICE),
            GoalEvents.trakOpened("c1", id, id, "manual"),
            GoalEvents.shareChanged(BOB, "ask"),
          ])
          const born = Events.trakForGoal(
            "a piece",
            "manual",
            goal,
            undefined,
            false,
            undefined,
            ALICE,
          )
          yield* runningFor(id, born)
          const told = yield* tool(goal, "message_trak", { trak: id, message: SAID })
          expect(told.status).toBe(200)
          yield* Deferred.succeed(release, undefined)
          yield* idle(id)
          expect(yield* heardOn(id)).toEqual([SAID])
          const waiting = lastTagged(yield* (yield* Store).events(id), "MessageWaiting")
          expect(waiting).toMatchObject({ composer: true })
          expect(waiting).not.toHaveProperty("by")
        }),
      ),
    )
  })

  it("through `message_subgoal` names no person, on a shared goal", async () => {
    const parent = GoalId.make("shared-parent")
    const sub = GoalId.make("messaged-sub")
    const planned = { title: "Sub", line: "A part.", finished: "It works." }
    await runFlowWithAgentLog(
      [onPrompt(/from the composer of the parent goal/, "Heard."), hangsOn(STARTED)],
      (_id, agentLog) =>
        hosted(
          Effect.gen(function* () {
            const goals = yield* GoalStore
            yield* seedLog(goals, parent, [
              GoalEvents.started(SPEC, ALICE),
              GoalEvents.shareChanged(BOB, "ask"),
              GoalEvents.subgoalOpened("g", sub, planned.title),
            ])
            yield* seedLog(goals, sub, [
              GoalEvents.started(subgoalSpec(planned, undefined), ALICE, { parent, call: "g" }),
              GoalEvents.turnEnded(sid, 0, undefined),
            ])
            const told = yield* tool(parent, "message_subgoal", { subgoal: sub, message: SAID })
            expect(told.status).toBe(200)
            const asked = yield* askedWith(agentLog, SAID)
            expect(asked?.prompt).toContain("from the composer of the parent goal")
            expect(asked?.prompt).not.toMatch(/@gh:1:/)
            yield* goalAt(sub, watching)
          }),
        ),
      goalLib(),
    )
  })
})
