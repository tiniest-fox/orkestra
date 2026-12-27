// A step asking its trak's owner for an MCP server the host offers and the owner has not
// connected, end to end: the agent calls `request_server` mid-turn, the turn ends once the
// CLI has read the answer, the trak holds on the `server` gate on every run mode, and the
// owner's answer resumes the same session — with the server, or told it is unavailable for
// the rest of the step.
//
// A goal's composer asks its goal's owner the same way, on the `server` gate of the goal: the
// last describe holds it to the same end-to-end, over a goal driver whose sessions are
// handed a tool server.
//
// The host is scripted: its list is a `Ref` the test moves between turns, as a person
// connecting their account moves the host's answer. The agent is scripted too, and its
// `request_server` turns hang until the test has made the call.

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { toWeb } from "@effect/platform/HttpServerResponse"
import { GoalDetailDto, McpToolListDto, McpToolResultDto } from "@orkestra/shared/dto/goals"
import { TrakDetailDto } from "@orkestra/shared/dto/trak"
import { Deferred, Effect, Either, Layer, Ref, Schedule, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { McpServer, type SessionRequest } from "../../src/agent/types/session.js"
import { GoalDrives, goalDrivesLayer } from "../../src/app/goal-drives.js"
import { goalRoutes, startGoal } from "../../src/app/goals.js"
import { actionRoutes } from "../../src/app/routes/actions.js"
import { stopRoutes } from "../../src/app/routes/stop.js"
import { trakRoutes } from "../../src/app/routes/trak.js"
import { trakToolRoutes } from "../../src/app/trak-tools.js"
import { People } from "../../src/app/people.js"
import { readCall } from "../../src/app/read-tools.js"
import { reportFor } from "../../src/app/report.js"
import { SNAPSHOTS, snapshotLogs } from "../../src/app/snapshot-logs.js"
import { USER_HEADER } from "../../src/app/access.js"
import { NO_CONNECTIONS } from "../../src/workflow/adapters/environment-shell.js"
import { Events } from "../../src/workflow/domain/event.js"
import { DeclaredServer } from "../../src/workflow/domain/mcp-servers.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { GoalEvents, type GoalState, replayGoal } from "../../src/workflow/domain/goal.js"
import { type GoalId, type TrakId, TrakState, UserId } from "../../src/workflow/domain/trak.js"
import { startDrive } from "../../src/app/drive.js"
import { Environment } from "../../src/workflow/ports/environment.js"
import { GoalStore } from "../../src/workflow/ports/goal-store.js"
import { Store } from "../../src/workflow/ports/store.js"
import { TurnTools } from "../../src/workflow/ports/turn-tools.js"
import { composer, type FlowDeps, runFlowWithAgentLog } from "../support/flow.js"
import { gated, mount } from "../support/http.js"
import { idle } from "../support/scenario.js"
import { type AgentLog, onPromptAfter, reply, type Turn } from "../support/scripted-agent.js"

const { call } = mount(actionRoutes, goalRoutes, stopRoutes, trakRoutes, trakToolRoutes)

const ANN = UserId.make("ann")
const BOB = UserId.make("bob")
const REASON = "The summary goes to #eng, and only Slack reaches it."
const SLACK_URL = "https://slack.example/mcp"

const OFFERED: readonly DeclaredServer[] = [DeclaredServer.Offered({ name: "slack" })]
const DIALED: readonly DeclaredServer[] = [
  DeclaredServer.Http({ name: "slack", url: SLACK_URL, headers: {} }),
]

/** A host whose list is whatever `listed` holds at each session start. */
const hostListing = (listed: Ref.Ref<readonly DeclaredServer[]>): Layer.Layer<Environment> =>
  Layer.succeed(Environment, {
    capture: () => Effect.succeed({}),
    engine: Effect.succeed({}),
    secretNames: Effect.succeed([]),
    connection: { ...NO_CONNECTIONS, servers: () => Effect.map(Ref.get(listed), Either.right) },
    credential: () => Effect.succeed(Either.right({})),
    credentialRefused: () => Effect.void,
    logins: () => Effect.succeed(new Map()),
  })

/** A turn that hangs until the test has called `request_server` as `call`, then reads its answer. */
const asking = (step: number, callId: string, heard: Deferred.Deferred<void>): Turn => ({
  label: `asks at ${String(step)}`,
  when: (r) => new RegExp(`artifact named \`${String(step)}-work\``).test(r.prompt),
  reply: "",
  hangs: true,
  answered: [{ call: callId, after: Deferred.await(heard) }],
})

const viewer = (who: UserId | undefined) => (who === undefined ? {} : { [USER_HEADER]: who })

const jsonOf = (response: Parameters<typeof toWeb>[0]) =>
  Effect.promise(async (): Promise<unknown> => {
    const parsed: unknown = JSON.parse(await toWeb(response).text())
    return parsed
  })

const detail = (id: TrakId, who: UserId) =>
  Effect.flatMap(
    call(new Request(`http://localhost/api/traks/${id}`, { headers: viewer(who) })),
    (r) => Effect.map(jsonOf(r), Schema.decodeUnknownSync(TrakDetailDto)),
  )

const answer = (id: TrakId, who: UserId, connected: boolean) =>
  Effect.flatMap(gated(id, { action: "server", connected }), (body) =>
    call(
      new Request(`http://localhost/api/traks/${id}/act`, {
        method: "POST",
        headers: { "content-type": "application/json", ...viewer(who) },
        body: JSON.stringify(body),
      }),
    ),
  )

const toolNames = (id: TrakId) =>
  Effect.flatMap(call(new Request(`http://localhost/api/traks/${id}/tools`)), (r) =>
    Effect.map(jsonOf(r), (j) =>
      Schema.decodeUnknownSync(McpToolListDto)(j).tools.map((t) => t.name),
    ),
  )

const requestServer = (id: TrakId, server: string, callId: string) =>
  Effect.flatMap(
    call(
      new Request(`http://localhost/api/traks/${id}/tools/request_server`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ call: callId, arguments: { server, reason: REASON } }),
      }),
    ),
    (r) => Effect.map(jsonOf(r), Schema.decodeUnknownSync(McpToolResultDto)),
  )

/** Wait until the trak's step `step` is open to the engine's tools. */
const turnOpenAt = (id: TrakId, step: number) =>
  Effect.flatMap(TurnTools, (tools) =>
    tools.current(id).pipe(
      Effect.repeat({
        until: (t) => t?.step === step,
        schedule: Schedule.spaced("1 millis"),
      }),
    ),
  ).pipe(Effect.timeout("20 seconds"), Effect.orDie)

const trakNow = (id: TrakId) =>
  Effect.flatMap(Store, (store) => Effect.map(store.events(id), (log) => replayHistory(id, log)))

const tagsOf = (id: TrakId) =>
  Effect.flatMap(Store, (store) => Effect.map(store.events(id), (log) => log.map((e) => e._tag)))

/** The requests the agent was handed whose prompt matches `pattern`. */
const requestsFor = (log: AgentLog, pattern: RegExp): readonly SessionRequest[] =>
  log.requests.filter((r) => pattern.test(r.prompt))

const tagOf = (e: { readonly _tag: string }): string => e._tag

/** The line the host's `Offered` Slack leaves on every step turn of an owned trak. */
const LEFT_OUT =
  /MCP server `slack` was left out of this turn: this turn.s owner has not connected it/

/** What anyone but the owner reads in its place. */
const STAND_IN = "An MCP server was left out of this turn."

const notesOf = (d: TrakDetailDto): readonly string[] =>
  d.transcript.flatMap((e) => (e._tag === "Note" ? [e.text] : []))

/** Whether `d`'s transcript holds the left-out line whole. */
const readsLeftOut = (d: TrakDetailDto): boolean => notesOf(d).some((text) => LEFT_OUT.test(text))

/**
 * What anyone but the owner reads at the gate: an ordinary question wait, with neither the
 * server nor the reason anywhere on the log, and an answer of theirs refused with nothing
 * appended.
 */
const seenByAnyoneElse = (id: TrakId) =>
  Effect.gen(function* () {
    const theirs = yield* detail(id, BOB)
    expect(theirs.state).toMatchObject({ _tag: "AwaitingHuman", step: 1, kind: "answers" })
    expect(theirs.serverRequests).toBeUndefined()
    expect(theirs.log.map(tagOf)).toContain("OwnerAsked")
    expect(JSON.stringify(theirs)).not.toContain("slack")
    expect(JSON.stringify(theirs)).not.toContain(REASON)
    // The line saying Slack was left out reaches them as a stand-in, so their count of
    // lines still meets the next `Activity` frame's `seq`.
    expect(theirs.transcript).toHaveLength((yield* detail(id, ANN)).transcript.length)
    expect(notesOf(theirs)).toContain(STAND_IN)
    const before = (yield* tagsOf(id)).length
    expect((yield* answer(id, BOB, true)).status).toBe(403)
    expect(yield* tagsOf(id)).toHaveLength(before)
  })

/**
 * Each press at the gate that would resume the step without the owner's answer, each sent
 * naming the gate, so what refuses it is who pressed rather than a gate it missed.
 */
const RESUMING_PRESSES: readonly { readonly path: string; readonly body: object }[] = [
  { path: "act", body: { action: "chat", message: "just post it" } },
  { path: "act", body: { action: "answer", answers: ["use email"] } },
  { path: "file", body: {} },
]

/** Every press but the owner's answer at the `server` gate, refused before anything lands. */
const othersRefusedAtGate = (id: TrakId) =>
  Effect.gen(function* () {
    const before = (yield* tagsOf(id)).length
    for (const who of [ANN, BOB]) {
      for (const press of RESUMING_PRESSES) {
        const response = yield* call(
          new Request(`http://localhost/api/traks/${id}/${press.path}`, {
            method: "POST",
            headers: { "content-type": "application/json", ...viewer(who) },
            body: JSON.stringify(yield* gated(id, press.body)),
          }),
        )
        expect(response.status).toBe(409)
      }
    }
    expect(yield* tagsOf(id)).toHaveLength(before)
  })

/** Every file one `snapshot_logs` call wrote into the trak's checkout, joined. */
const snapshotText = (id: TrakId) =>
  Effect.gen(function* () {
    const trak = yield* trakNow(id)
    const readable = yield* (yield* People).readable({ trak: id })
    yield* snapshotLogs(trak, {}, readable, (text) => text)
    const root = join(trak.worktree?.path ?? "", SNAPSHOTS)
    return readdirSync(root, { recursive: true, encoding: "utf8", withFileTypes: false })
      .filter((p) => p.endsWith(".jsonl"))
      .map((p) => readFileSync(join(root, p), "utf8"))
      .join("\n")
  })

/**
 * The three readers that write a trak's raw log for someone who is not its owner — a read
 * tool, `snapshot_logs` and the report — each with the request and its answer on the log,
 * and none of them naming the server or the reason.
 */
const logReadersConceal = (id: TrakId) =>
  Effect.gen(function* () {
    const read = yield* readCall(
      { kind: "trak", trak: yield* trakNow(id) },
      "read_events",
      { trak: id },
      (text) => text,
    )
    const report = yield* reportFor(id, { note: undefined, includeLog: true })
    const snapshot = yield* snapshotText(id)
    for (const out of [JSON.stringify(read), JSON.stringify(report), snapshot]) {
      expect(out).toContain("OwnerAsked")
      expect(out).toContain("OwnerAnswered")
      expect(out).not.toContain("slack")
      expect(out).not.toContain(REASON)
    }
  })

/**
 * The session step 1 first ran on, and the request that resumed it on `resume` words —
 * which must exist, or a comparison of the two passes on two absences.
 */
const sessionsOf = (log: AgentLog, resume: RegExp) => {
  const [first] = requestsFor(log, /artifact named `1-work`/)
  const [resumed] = requestsFor(log, resume)
  expect(first?.sessionId).toBeDefined()
  expect(resumed).toBeDefined()
  return { first: first?.sessionId, resumed }
}

/**
 * The owner connects, so the host's next list dials Slack: the same session resumes with
 * it, on the words that say so, and the step goes on to file.
 */
const connected = (
  id: TrakId,
  agent: Effect.Effect<AgentLog>,
  listed: Ref.Ref<readonly DeclaredServer[]>,
) =>
  Effect.gen(function* () {
    yield* Ref.set(listed, DIALED)
    expect((yield* answer(id, ANN, true)).status).toBe(202)
    yield* idle(id)
    const { first, resumed } = sessionsOf(yield* agent, /`slack` is connected/)
    expect(resumed?.resumeFrom).toBe(first)
    expect(resumed?.mcpServers?.["slack"]).toEqual(McpServer.Http({ url: SLACK_URL, headers: {} }))
    expect((yield* detail(id, ANN)).serverRequests).toEqual([
      { step: 1, server: "slack", reason: REASON, connected: true },
    ])
    expect((yield* trakNow(id)).state._tag).toBe("Finished")
  })

/**
 * The turn the decline resumed at `step` is offered no request tool, and a call is
 * refused; then it is let file.
 */
const withheldAt = (id: TrakId, step: number, carryOn: Deferred.Deferred<void>) =>
  Effect.gen(function* () {
    yield* turnOpenAt(id, step)
    expect(yield* toolNames(id)).not.toContain("request_server")
    expect((yield* requestServer(id, "slack", "toolu_again")).isError).toBe(true)
    yield* Deferred.succeed(carryOn, undefined)
  })

/** An `auto` trak, its plan taken in advance, on a drive of its own as a route starts one. */
const createAuto = (id: TrakId, owner?: UserId) =>
  startDrive(id, () => Events.trakCreated("Post the summary", undefined, "auto", false, owner))

/** One `ann` owns. */
const createOwned = (id: TrakId) => createAuto(id, ANN)

/** Ask for Slack from step `step`, and wait for the trak to stand at the gate. */
const askAt = (id: TrakId, step: number, heard: Deferred.Deferred<void>) =>
  Effect.gen(function* () {
    yield* turnOpenAt(id, step)
    expect(yield* toolNames(id)).toContain("request_server")
    const said = yield* requestServer(id, "slack", `toolu_${String(step)}`)
    expect(said.isError).toBe(false)
    expect(said.text).toContain("Asked the owner to connect `slack`")
    yield* Deferred.succeed(heard, undefined)
    yield* idle(id)
  })

const flow = (
  turns: readonly Turn[],
  body: (
    id: TrakId,
    agent: Effect.Effect<AgentLog>,
    listed: Ref.Ref<readonly DeclaredServer[]>,
  ) => Effect.Effect<void, unknown, FlowDeps>,
) =>
  Effect.runPromise(
    Effect.flatMap(Ref.make<readonly DeclaredServer[]>(OFFERED), (listed) =>
      Effect.promise(() =>
        runFlowWithAgentLog(
          turns,
          (id, agent) => Effect.orDie(body(id, agent, listed)),
          undefined,
          undefined,
          undefined,
          undefined,
          hostListing(listed),
        ),
      ),
    ),
  )

describe("a step asking its owner for a server the host offers", () => {
  it("holds an auto trak on the gate, shows the request to the owner alone, and resumes the same session with the server once connected", async () => {
    const heard = Effect.runSync(Deferred.make<void>())
    await flow(
      [
        composer("work"),
        asking(1, "toolu_1", heard),
        onPromptAfter(/`slack` is connected/, Effect.void, reply.artifact("posted")),
      ],
      (id, agent, listed) =>
        Effect.gen(function* () {
          yield* createOwned(id)
          yield* askAt(id, 1, heard)

          // The gate holds on `auto`, and nothing but the owner moves it.
          expect(yield* tagsOf(id)).toContain("ServerRequested")
          expect((yield* trakNow(id)).state).toEqual(
            TrakState.AwaitingHuman({ step: 1, kind: "server" }),
          )

          const mine = yield* detail(id, ANN)
          expect(mine.state).toMatchObject({ _tag: "AwaitingHuman", step: 1, kind: "answers" })
          expect(mine.serverRequests).toEqual([{ step: 1, server: "slack", reason: REASON }])
          expect(readsLeftOut(mine)).toBe(true)

          yield* seenByAnyoneElse(id)
          yield* othersRefusedAtGate(id)

          yield* connected(id, agent, listed)
        }),
    )
  })

  it("resumes without the server once declined, stops offering it for that step, and asks again at a later step", async () => {
    const heardFirst = Effect.runSync(Deferred.make<void>())
    const heardLater = Effect.runSync(Deferred.make<void>())
    const carryOn = Effect.runSync(Deferred.make<void>())
    await flow(
      [
        composer("work", "work"),
        asking(1, "toolu_1", heardFirst),
        onPromptAfter(
          /`slack` is unavailable for this step/,
          Deferred.await(carryOn),
          reply.artifact("posted nowhere"),
        ),
        asking(2, "toolu_2", heardLater),
      ],
      (id, agent) =>
        Effect.gen(function* () {
          yield* createOwned(id)
          yield* askAt(id, 1, heardFirst)
          expect((yield* answer(id, ANN, false)).status).toBe(202)

          yield* withheldAt(id, 1, carryOn)

          // Step 2 is a later step: Slack is offered again, and asking holds the trak again.
          yield* askAt(id, 2, heardLater)
          expect((yield* trakNow(id)).state).toEqual(
            TrakState.AwaitingHuman({ step: 2, kind: "server" }),
          )

          const { first, resumed } = sessionsOf(
            yield* agent,
            /`slack` is unavailable for this step/,
          )
          expect(resumed?.resumeFrom).toBe(first)
          expect(resumed?.mcpServers?.["slack"]).toBeUndefined()
          expect((yield* detail(id, ANN)).serverRequests).toEqual([
            { step: 1, server: "slack", reason: REASON, connected: false },
            { step: 2, server: "slack", reason: REASON },
          ])
          yield* logReadersConceal(id)
        }),
    )
  })
})

describe("a turn that cannot ask", () => {
  it("offers no request tool to a turn with no owner, and its turn runs as before", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    await flow(
      [
        composer("work"),
        onPromptAfter(/artifact named `1-work`/, Deferred.await(release), reply.artifact("done")),
      ],
      (id) =>
        Effect.gen(function* () {
          yield* createAuto(id)
          yield* turnOpenAt(id, 1)
          expect(yield* toolNames(id)).not.toContain("request_server")
          // With no owner the sign-in is nobody's, so anyone reads the line whole.
          expect(readsLeftOut(yield* detail(id, BOB))).toBe(true)
          yield* Deferred.succeed(release, undefined)
          yield* idle(id)
          expect(yield* tagsOf(id)).not.toContain("ServerRequested")
          expect((yield* trakNow(id)).state._tag).toBe("Finished")
        }),
    )
  })

  it("offers no request tool where the host lists no offered server", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    await flow(
      [
        composer("work"),
        onPromptAfter(/artifact named `1-work`/, Deferred.await(release), reply.artifact("done")),
      ],
      (id, agent, listed) =>
        Effect.gen(function* () {
          yield* Ref.set(listed, DIALED)
          yield* createOwned(id)
          yield* turnOpenAt(id, 1)
          expect(yield* toolNames(id)).not.toContain("request_server")
          yield* Deferred.succeed(release, undefined)
          yield* idle(id)
          expect((yield* trakNow(id)).state._tag).toBe("Finished")
          expect(requestsFor(yield* agent, /artifact named `1-work`/)).toHaveLength(1)
        }),
    )
  })
})

/** What each goal session is handed for its tools; the test makes the calls itself. */
const GOAL_SERVER = McpServer.Http({ url: "http://127.0.0.1:1/goal" })
const GOAL_TOOLS = () => ({
  here: GOAL_SERVER,
  reached: { tools: GOAL_SERVER, connection: () => GOAL_SERVER, reach: () => Effect.void },
})

const goalDetail = (id: GoalId, who: UserId) =>
  Effect.flatMap(
    call(new Request(`http://localhost/api/goals/${id}`, { headers: viewer(who) })),
    (r) => Effect.map(jsonOf(r), Schema.decodeUnknownSync(GoalDetailDto)),
  )

const goalPress = (id: GoalId, who: UserId, body: object) =>
  call(
    new Request(`http://localhost/api/goals/${id}/act`, {
      method: "POST",
      headers: { "content-type": "application/json", ...viewer(who) },
      body: JSON.stringify(body),
    }),
  )

const goalToolNames = (id: GoalId) =>
  Effect.flatMap(call(new Request(`http://localhost/api/goals/${id}/tools`)), (r) =>
    Effect.map(jsonOf(r), (j) =>
      Schema.decodeUnknownSync(McpToolListDto)(j).tools.map((t) => t.name),
    ),
  )

const goalTool = (id: GoalId, name: string, callId: string, args: object) =>
  Effect.flatMap(
    call(
      new Request(`http://localhost/api/goals/${id}/tools/${name}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ call: callId, arguments: args }),
      }),
    ),
    (r) => Effect.map(jsonOf(r), Schema.decodeUnknownSync(McpToolResultDto)),
  )

const goalLog = (id: GoalId) => Effect.flatMap(GoalStore, (store) => store.events(id))

const goalSettles = (id: GoalId, tag: GoalState["_tag"]) =>
  Effect.map(goalLog(id), (log) => replayGoal(id, log)?.state).pipe(
    Effect.repeat({ until: (s) => s?._tag === tag, schedule: Schedule.spaced("1 millis") }),
    Effect.timeout("20 seconds"),
    Effect.orDie,
  )

const goalTurnOpen = (id: GoalId) =>
  Effect.flatMap(TurnTools, (tools) =>
    tools
      .currentGoal(id)
      .pipe(
        Effect.repeat({ until: (t) => t !== undefined, schedule: Schedule.spaced("1 millis") }),
      ),
  ).pipe(Effect.timeout("20 seconds"), Effect.orDie)

/** Start a goal `owner` owns, and wait for its first composer turn to open to its tools. */
const goalOpen = (owner: UserId | undefined) =>
  Effect.gen(function* () {
    const spec = {
      file: "ship",
      title: "Ship it",
      line: "Ship",
      finished: "It ships.",
      limits: {},
    }
    const id = yield* startGoal("ship", GoalEvents.started(spec, owner))
    yield* goalTurnOpen(id)
    return id
  })

/** The composer asks for Slack once, is refused a second time, and the goal reaches the gate. */
const goalAsks = (id: GoalId, heard: Deferred.Deferred<void>) =>
  Effect.gen(function* () {
    expect(yield* goalToolNames(id)).toContain("request_server")
    const wrong = yield* goalTool(id, "request_server", "toolu_w", { server: "x", reason: REASON })
    expect(wrong.text).toContain("You can ask for `slack`")
    const asked = { server: "slack", reason: REASON }
    const said = yield* goalTool(id, "request_server", "toolu_1", asked)
    expect(said).toMatchObject({ isError: false })
    expect(said.text).toContain("Asked the goal's owner to connect `slack`")
    const again = yield* goalTool(id, "request_server", "toolu_2", asked)
    expect(again.text).toContain("already asked")
    // Answered, and the turn still runs until the CLI has read it.
    expect((yield* goalLog(id)).map(tagOf)).not.toContain("ServerRequested")
    yield* Deferred.succeed(heard, undefined)
    yield* goalSettles(id, "AtGate")
  })

/** What anyone but the owner reads of the request and its answer, on every reader. */
const goalConceals = (id: GoalId) =>
  Effect.gen(function* () {
    const theirs = yield* goalDetail(id, BOB)
    expect(theirs.serverRequests).toBeUndefined()
    expect(theirs.log.map(tagOf)).toContain("OwnerAsked")
    const goal = replayGoal(id, yield* goalLog(id))
    if (goal === undefined) return yield* Effect.die("the goal has no log")
    const reads = yield* Effect.forEach(["read_goal", "read_events"] as const, (name) =>
      readCall({ kind: "goal", goal }, name, { goal: id }, (text) => text),
    )
    for (const out of [theirs, ...reads].map((o) => JSON.stringify(o))) {
      expect(out).toContain("OwnerAsked")
      expect(out).not.toContain("slack")
      expect(out).not.toContain(REASON)
      expect(out).not.toContain("AnswerServer")
      expect(out).not.toContain("ServerAnswered")
    }
  })

/** The gate as the wire draws it, and every press but the owner's answer refused at it. */
const goalGateHolds = (id: GoalId) =>
  Effect.gen(function* () {
    const mine = yield* goalDetail(id, ANN)
    expect(mine.goal.state).toEqual({ _tag: "AtGate", gate: "owner" })
    expect(mine.goal.offers).toEqual([])
    expect(mine.serverRequests).toEqual([{ call: "toolu_1", server: "slack", reason: REASON }])
    yield* goalConceals(id)
    const before = (yield* goalLog(id)).length
    const answered = { _tag: "AnswerServer", connected: true }
    expect((yield* goalPress(id, BOB, answered)).status).toBe(403)
    expect((yield* goalPress(id, ANN, { _tag: "Chat", message: "go on" })).status).toBe(409)
    expect(yield* goalLog(id)).toHaveLength(before)
  })

const goalFlow = (
  turns: readonly Turn[],
  body: (
    agent: Effect.Effect<AgentLog>,
    listed: Ref.Ref<readonly DeclaredServer[]>,
  ) => Effect.Effect<void, unknown, FlowDeps>,
) =>
  flow(turns, (_id, agent, listed) =>
    body(agent, listed).pipe(Effect.provide(goalDrivesLayer(GOAL_TOOLS))),
  )

const goalAsking = (heard: Deferred.Deferred<void>): Turn => ({
  label: "goal composer asks",
  when: (r) => /Open the traks you are confident in/.test(r.prompt),
  reply: "",
  hangs: true,
  answered: [{ call: "toolu_1", after: Deferred.await(heard) }],
})

describe("a goal's composer asking the goal's owner for a server the host offers", () => {
  it("waits on the owner alone, and resumes the same session with the server once connected", async () => {
    const heard = Effect.runSync(Deferred.make<void>())
    await goalFlow(
      [goalAsking(heard), onPromptAfter(/connected `slack`, and its tools/, Effect.void, "On it.")],
      (agent, listed) =>
        Effect.gen(function* () {
          const id = yield* goalOpen(ANN)
          yield* goalAsks(id, heard)
          yield* goalGateHolds(id)
          yield* Ref.set(listed, DIALED)
          const answered = { _tag: "AnswerServer", connected: true }
          expect((yield* goalPress(id, ANN, answered)).status).toBe(202)
          yield* goalSettles(id, "Watching")

          const [first, resumed] = (yield* agent).requests
          expect(resumed?.resumeFrom).toBe(first?.sessionId)
          expect(resumed?.mcpServers?.["slack"]).toEqual(
            McpServer.Http({ url: SLACK_URL, headers: {} }),
          )
          expect((yield* goalDetail(id, ANN)).serverRequests).toMatchObject([{ connected: true }])
          yield* goalConceals(id)
          // An answer with nothing asked is refused.
          expect((yield* goalPress(id, ANN, answered)).status).toBe(409)
        }),
    )
  })

  it("resumes without the server once declined, and is not offered it again on the goal", async () => {
    const heard = Effect.runSync(Deferred.make<void>())
    const carryOn = Effect.runSync(Deferred.make<void>())
    await goalFlow(
      [
        goalAsking(heard),
        onPromptAfter(/carry on without `slack`/, Deferred.await(carryOn), "Without it, then."),
      ],
      (agent) =>
        Effect.gen(function* () {
          const id = yield* goalOpen(ANN)
          yield* goalAsks(id, heard)
          const declined = { _tag: "AnswerServer", connected: false }
          expect((yield* goalPress(id, ANN, declined)).status).toBe(202)
          yield* goalTurnOpen(id)
          expect(yield* goalToolNames(id)).not.toContain("request_server")
          const args = { server: "slack", reason: REASON }
          expect((yield* goalTool(id, "request_server", "toolu_3", args)).isError).toBe(true)
          yield* Deferred.succeed(carryOn, undefined)
          yield* goalSettles(id, "Watching")
          const [first, resumed] = (yield* agent).requests
          expect(resumed?.resumeFrom).toBe(first?.sessionId)
          expect(resumed?.mcpServers?.["slack"]).toBeUndefined()
        }),
    )
  })

  it("offers no request tool on a goal with no owner, or once its turn is over", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    await goalFlow([onPromptAfter(/./, Deferred.await(release), "Nothing yet.")], () =>
      Effect.gen(function* () {
        const id = yield* goalOpen(undefined)
        expect(yield* goalToolNames(id)).not.toContain("request_server")
        yield* Deferred.succeed(release, undefined)
        yield* goalSettles(id, "Watching")
        const args = { server: "slack", reason: REASON }
        const late = yield* goalTool(id, "request_server", "toolu_late", args)
        expect(late.text).toContain("not in a composer turn")
        expect(yield* (yield* GoalDrives).running(id)).toBe(false)
      }),
    )
  })
})
