// The trak composer's conversation: a person talking to the composer while a step runs,
// and the plan it proposes beside that step.
//
// The scripted agent stands in for both turns at once. The conversation turn is held open
// by a `Deferred` while the test makes the composer's tool calls itself, through
// `composerToolCall` — a flow test hands the session no tool server — and the step's turn
// is held, or hangs, so there is a running step for the plan to be proposed beside.

import { Deferred, Effect, Schedule } from "effect"
import { toWeb, type HttpServerResponse } from "@effect/platform/HttpServerResponse"
import { describe, expect, it } from "vitest"
import { composer, onGit, runFlowWithAgentLog, step, stepHangs } from "../support/flow.js"
import { addOrigin, git } from "../support/git.js"
import { gated, mount } from "../support/http.js"
import { act, create, human, idle } from "../support/scenario.js"
import { type AgentLog, failsToStartOn, reply, type Turn } from "../support/scripted-agent.js"
import { ComposerDrives, holdComposerMessage } from "../../src/app/composer-drives.js"
import { composerToolCall } from "../../src/app/composer-tools.js"
import { actionRoutes } from "../../src/app/routes/actions.js"
import {
  carryOutFate,
  COMPOSER_SIDE,
  Drives,
  type HandOffAnswer,
  keepHandOff,
  openHandOff,
} from "../../src/app/drive.js"
import { type Event, Events } from "../../src/workflow/domain/event.js"
import type { SessionRequest } from "../../src/agent/types/session.js"
import type { TranscriptEntry } from "../../src/agent/types/transcript-entry.js"
import type { MidStepPlan, RunningFate } from "../../src/workflow/domain/outputs/mid-step.js"
import { Proposal, type Step } from "../../src/workflow/domain/outputs/proposal.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import {
  type RunMode,
  type Trak,
  type TrakId,
  UserId,
  waitingPlan,
} from "../../src/workflow/domain/trak.js"
import { type InFlightTurn, Runs } from "../../src/workflow/ports/runs.js"
import { Store } from "../../src/workflow/ports/store.js"

const SAID = "Should this also cover the config file?"
const PERSON = UserId.make("ada")

const current = (id: TrakId) =>
  Effect.map(
    Effect.flatMap(Store, (store) => store.events(id)),
    (events) => replayHistory(id, events),
  ).pipe(Effect.orDie)

/** Wait until the trak satisfies `enough` — a drive or a conversation forked a moment ago. */
const until = (id: TrakId, enough: (t: Trak) => boolean) =>
  current(id).pipe(
    Effect.repeat({ until: enough, schedule: Schedule.spaced("1 millis") }),
    Effect.timeout("20 seconds"),
    Effect.orDie,
  )

/** Wait until a conversation turn of this trak's composer is running. */
const conversing = (id: TrakId) =>
  Effect.flatMap(ComposerDrives, (drives) => drives.running(id)).pipe(
    Effect.repeat({ until: (running) => running, schedule: Schedule.spaced("1 millis") }),
    Effect.timeout("20 seconds"),
    Effect.orDie,
  )

/** Wait until the step's turn has a run record — what a stop reads its session off. */
const turnRecorded = (id: TrakId) =>
  Effect.gen(function* () {
    const runs = yield* Runs
    yield* runs.inFlight(id).pipe(
      Effect.repeat({
        until: (turn) => turn !== undefined,
        schedule: Schedule.spaced("1 millis"),
      }),
      Effect.timeout("20 seconds"),
      Effect.orDie,
    )
    return yield* runs.inFlight(id).pipe(Effect.orDie)
  })

const events = (id: TrakId) => Effect.flatMap(Store, (store) => store.events(id)).pipe(Effect.orDie)

const tagged = (log: readonly Event[], tag: Event["_tag"]): number =>
  log.filter((e) => e._tag === tag).length

/** What the conversation turn said, off the event that ended it. */
const conversedText = (log: readonly Event[]): string | undefined => {
  const ended = log.find((e) => e._tag === "ComposerConversed")
  return ended?._tag === "ComposerConversed" ? ended.text : undefined
}

/** The compose entry each `ComposerReturned` names, in log order. */
const composerEntries = (log: readonly Event[]): readonly (number | undefined)[] =>
  log.flatMap((e) => (e._tag === "ComposerReturned" ? [e.entry] : []))

// Predicates at module level: a flow body is already four callbacks deep.
const working = (t: Trak): boolean => t.state._tag === "AgentWorking"
const atGate = (t: Trak): boolean => t.state._tag === "AwaitingHuman"
const composing = (t: Trak): boolean => t.state._tag === "Composing"
const allRead = (t: Trak): boolean => t.composerMessages.length === 0
const textsOf = (t: Trak): readonly string[] => t.composerMessages.map((m) => m.message)
const promptHas =
  (text: string) =>
  (r: SessionRequest): boolean =>
    r.prompt.includes(text)
const isWait = (e: TranscriptEntry): boolean => e._tag === "Note" && e.text === "Waiting"
const notStep = (r: SessionRequest): boolean => !r.prompt.includes("artifact named")
const resumedFrom = (r: SessionRequest) => r.resumeFrom
const entryName = (s: Step): string => ("agent" in s ? s.agent : s.type)
const deliveredAs =
  (key: string) =>
  (e: Event): boolean =>
    e._tag === "MessageDelivered" && e.id === key
const notApplied = (p: MidStepPlan): boolean => p.outcome._tag !== "Applied"

/** A person's replan off the gate, taking the drive over as the act route does. */
const replanOffGate = (id: TrakId, turn: InFlightTurn | undefined) =>
  Effect.flatMap(Drives, (drives) =>
    drives.takeOver(id, () =>
      Events.humanActed(1, human.replan("Smaller."), turn?.sessionId, turn?.usage),
    ),
  )

const approvePlan = (): Event => Events.humanActed(0, human.approve())
const approveStep = (): Event => Events.humanActed(1, human.approve())
const archive = (): Event => Events.abandoned("not wanted")

/** The Compose bar's door, as the act route calls it. */
const say = (id: TrakId, message: string) =>
  holdComposerMessage(id, message, undefined, ".").pipe(Effect.orDie)

/** The composer's `propose_plan` call: a review after the running step, and its fate. */
const propose = (id: TrakId, running: RunningFate, ambiguity = "none") =>
  composerToolCall(id, COMPOSER_SIDE, "propose_plan", {
    arguments: {
      title: "Add a --json flag, reviewed",
      steps: [{ agent: "review", instruction: "Review the flag." }],
      ambiguity,
      running,
    },
  }).pipe(Effect.orDie)

/** A conversation turn, matched on what only its prompt says, held until `release`. */
const conversation = (release: Deferred.Deferred<void>): Turn => ({
  label: "converse",
  when: (r) => r.prompt.includes("## What the person said"),
  reply: "It should; I have proposed a review after this step.",
  waits: [4, 2],
  until: Deferred.await(release),
})

/** The step at 1, held until `release` and taking what is steered into it. */
const hearing = (release: Deferred.Deferred<void>): Turn => ({
  ...step(
    1,
    "work",
    '```json\n{"type":"artifact","ambiguity":"none","sections":{"Summary":"Added --json"}}\n```',
  ),
  until: Deferred.await(release),
  hears: true,
})

/** A composer turn asked again — a reconsult, or a replan. */
const askedAgain: Turn = {
  ...composer("work"),
  label: "asked again",
  when: (r) => r.prompt.includes("## Asked again"),
}

const ARTIFACT =
  '```json\n{"type":"artifact","ambiguity":"none","sections":{"Summary":"Done"}}\n```'

/** Start the trak on `mode`, the plan approved, with the step at 1 running and a conversation open. */
const runningAndTalking = (id: TrakId, mode: RunMode = "manual") =>
  Effect.gen(function* () {
    // Forked, as a press is: on any mode but manual the plan is taken and the held step
    // entered inside the drive.
    const drives = yield* Drives
    yield* drives.start(id, () => Events.trakCreated("Add a --json flag", undefined, mode))
    if (mode === "manual") {
      yield* idle(id)
      yield* drives.start(id, approvePlan)
    }
    yield* until(id, working)
    yield* say(id, SAID)
    yield* conversing(id)
  })

describe("a conversation turn while a step runs", () => {
  it("is the composer's: the step is never handed the message, and runs on to its gate", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog(
      [composer("work"), hearing(step1), conversation(talk)],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* runningAndTalking(id)
          // Waiting for the composer, never for the step.
          const said = yield* current(id)
          expect(textsOf(said)).toStrictEqual([SAID])
          expect(said.messages).toStrictEqual([])

          yield* Deferred.succeed(talk, undefined)
          yield* until(id, allRead)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)

          const log = yield* events(id)
          expect(tagged(log, "MessageWaiting")).toBe(0)
          expect(tagged(log, "ComposerAsked")).toBe(1)
          expect(tagged(log, "ComposerConversed")).toBe(1)
          // The reply is on the log, so a reload draws it and a replay reproduces it.
          expect(conversedText(log)).toBe("It should; I have proposed a review after this step.")
          expect(tagged(log, "AgentReturned")).toBe(1)
          expect((yield* current(id)).state._tag).toBe("AwaitingHuman")
          // It resumed the composer's own session, and was told what the person said.
          const requests = (yield* agentLog).requests
          const talked = requests.find(promptHas("## What the person said"))
          expect(talked?.resumeFrom).toBe(requests[0]?.sessionId)
          expect(talked?.prompt).toContain(SAID)
          // One line per stretch of waiting, as a step's transcript keeps it.
          const lines = yield* (yield* Store).transcript(id)
          expect(lines.filter(isWait)).toHaveLength(2)
        }),
    )
  })

  it("shares one composer session with a chat at the plan gate and a reconsult", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    const planChat: Turn = {
      ...composer("work"),
      label: "plan chat",
      when: (r) =>
        r.resumeFrom !== undefined &&
        !r.prompt.includes("artifact named") &&
        !r.prompt.includes("## What the person said") &&
        !r.prompt.includes("## Asked again"),
    }
    await runFlowWithAgentLog(
      [composer("work"), askedAgain, conversation(talk), planChat, hearing(step1)],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* create(id, "Add a --json flag")
          yield* act(id, 0, human.chat("Keep it to one step."))
          yield* (yield* Drives).start(id, approvePlan)
          yield* until(id, working)
          yield* say(id, SAID)
          yield* Deferred.succeed(talk, undefined)
          yield* until(id, allRead)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)
          yield* act(id, 1, human.replan("Split it in two."))

          const requests = (yield* agentLog).requests.filter(notStep)
          const first = requests[0]?.sessionId
          // The plan gate's chat, the conversation and the replan, each on the first session.
          expect(requests).toHaveLength(4)
          expect(requests.slice(1).map(resumedFrom)).toStrictEqual([first, first, first])
          expect((yield* current(id)).composerSession).toBe(first)
          // The chat at the plan gate is the first entry's turn again; the replan, its own.
          expect(composerEntries(yield* events(id))).toStrictEqual([0, 0, 2])
        }),
    )
  })
})

describe("a plan proposed beside the running step, on manual", () => {
  it("waits at the plan gate; approving `continue` leaves the turn running", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog(
      [composer("work"), hearing(step1), conversation(talk), step(3, "review", ARTIFACT)],
      (id) =>
        Effect.gen(function* () {
          yield* runningAndTalking(id)
          const answered = yield* propose(id, { fate: "continue" })
          expect(answered?.isError).toBe(false)
          const waiting = waitingPlan(yield* current(id))
          expect(waiting?.step).toBe(1)
          // Manual stands at every gate already, so the plan puts no hold on the step.
          expect(waiting?.held).toBe(false)

          if (waiting === undefined) return
          yield* carryOutFate(id, waiting, ".", PERSON)
          const applied = yield* current(id)
          expect(applied.state._tag).toBe("AgentWorking")
          expect(applied.midStep[0]?.outcome._tag).toBe("Applied")
          expect(applied.holding).toBe(false)
          expect(applied.plan?.steps.map(entryName)).toStrictEqual([
            "compose",
            "work",
            "compose",
            "review",
          ])

          yield* Deferred.succeed(talk, undefined)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)
          // The step ran on to its own gate, its one turn never stopped.
          expect(tagged(yield* events(id), "AgentReturned")).toBe(1)
        }),
    )
  })

  it("approving `interrupt` delivers the message to the running turn", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog([composer("work"), hearing(step1), conversation(talk)], (id) =>
      Effect.gen(function* () {
        yield* runningAndTalking(id)
        yield* turnRecorded(id)
        yield* propose(id, { fate: "interrupt", message: "Leave the config file alone." })
        const waiting = waitingPlan(yield* current(id))
        if (waiting === undefined) return expect.fail("no plan waiting")
        yield* carryOutFate(id, waiting, ".", PERSON)

        yield* Deferred.succeed(talk, undefined)
        yield* Deferred.succeed(step1, undefined)
        yield* idle(id)
        const log = yield* events(id)
        expect(log.some(deliveredAs(waiting.id))).toBe(true)
        expect(tagged(log, "AgentReturned")).toBe(1)
        expect((yield* current(id)).messages).toStrictEqual([])
      }),
    )
  })

  it("approving `stop` kills the turn and runs the step again on the instruction", async () => {
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog(
      [composer("work"), stepHangs(1, "work"), conversation(talk), step(3, "work", ARTIFACT)],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* runningAndTalking(id)
          yield* turnRecorded(id)
          yield* propose(id, { fate: "stop", instruction: "Start from the parser instead." })
          const waiting = waitingPlan(yield* current(id))
          if (waiting === undefined) return expect.fail("no plan waiting")
          expect(yield* carryOutFate(id, waiting, ".", PERSON)).toBe(true)
          yield* idle(id)
          yield* Deferred.succeed(talk, undefined)

          const log = yield* events(id)
          expect(tagged(log, "MidStepApproved")).toBe(1)
          const rerun = (yield* agentLog).requests.find(promptHas("artifact named `3-work`"))
          expect(rerun?.prompt).toContain("Start from the parser instead.")
          const after = yield* current(id)
          expect(after.state).toMatchObject({ _tag: "AwaitingHuman", step: 3 })
        }),
    )
  })
})

/** The act route, pressed with no user header — as every press is on an engine no host names users on. */
const { post } = mount(actionRoutes)

describe("Approve on the act route, with no user named", () => {
  const fates: readonly RunningFate[] = [
    { fate: "continue" },
    { fate: "interrupt", message: "Leave the config file alone." },
    { fate: "stop", instruction: "Start from the parser instead." },
  ]
  for (const running of fates) {
    it(`records \`${running.fate}\` as approved`, async () => {
      const step1 = Effect.runSync(Deferred.make<void>())
      const talk = Effect.runSync(Deferred.make<void>())
      const turns =
        running.fate === "stop"
          ? [composer("work"), stepHangs(1, "work"), conversation(talk), step(3, "work", ARTIFACT)]
          : [composer("work"), hearing(step1), conversation(talk)]
      await runFlowWithAgentLog(turns, (id) =>
        Effect.gen(function* () {
          yield* runningAndTalking(id)
          yield* turnRecorded(id)
          yield* propose(id, running)
          const waiting = waitingPlan(yield* current(id))
          if (waiting === undefined) return expect.fail("no plan waiting")

          const pressed = yield* post(
            id,
            "act",
            yield* gated(id, { action: "approve", midStep: waiting.id }),
          )
          expect(pressed.status).toBe(202)
          if (running.fate === "stop") yield* idle(id)
          const log = yield* events(id)
          expect(tagged(log, "MidStepApproved")).toBe(1)
          expect((yield* current(id)).midStep[0]?.outcome._tag).toBe("Applied")

          yield* Deferred.succeed(talk, undefined)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)
        }),
      )
    })
  }
})

/** The body the act route answered with. */
const refusalOf = (response: HttpServerResponse) =>
  Effect.promise(async (): Promise<unknown> => {
    const parsed: unknown = JSON.parse(await toWeb(response).text())
    return parsed
  })

/**
 * The Compose tab's Approve names the plan it drew. Pressed after that plan stopped waiting
 * beside the running step, it is refused and the log does not move: no gate's Approve, no
 * newer plan's.
 */
const approvedTooLate = (id: TrakId, plan: string) =>
  Effect.gen(function* () {
    const before = yield* events(id)
    const response = yield* post(id, "act", yield* gated(id, { action: "approve", midStep: plan }))
    expect(response.status).toBe(409)
    expect(yield* refusalOf(response)).toStrictEqual({ _tag: "GateMoved" })
    const after = yield* events(id)
    expect(after).toHaveLength(before.length)
    expect([tagged(after, "HumanActed"), tagged(after, "MidStepApproved")]).toStrictEqual([
      tagged(before, "HumanActed"),
      0,
    ])
  })

describe("a mid-step Approve that names a plan no longer waiting", () => {
  it("is refused once the step has reached its held gate, rather than approving the document", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog([composer("work"), hearing(step1), conversation(talk)], (id) =>
      Effect.gen(function* () {
        // Smart takes a plan with no ambiguity at once; this one is unsure, so it waits.
        yield* runningAndTalking(id, "smart")
        yield* propose(id, { fate: "continue" }, "a_lot")
        const seen = waitingPlan(yield* current(id))
        if (seen === undefined) return expect.fail("no plan waiting")
        yield* Deferred.succeed(talk, undefined)
        yield* until(id, allRead)
        yield* Deferred.succeed(step1, undefined)
        yield* until(id, atGate)

        yield* approvedTooLate(id, seen.id)
        const held = yield* current(id)
        expect(held.state).toMatchObject({ _tag: "AwaitingHuman", step: 1 })
        expect(held.midStep[0]?.outcome._tag).toBe("Waiting")
      }),
    )
  })

  it("is refused once the composer has proposed a newer plan, rather than approving that one", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog([composer("work"), hearing(step1), conversation(talk)], (id) =>
      Effect.gen(function* () {
        yield* runningAndTalking(id)
        yield* propose(id, { fate: "continue" })
        const seen = waitingPlan(yield* current(id))
        if (seen === undefined) return expect.fail("no plan waiting")
        yield* propose(id, { fate: "interrupt", message: "Leave the config file alone." })
        const newer = waitingPlan(yield* current(id))
        expect(newer?.id).not.toBe(seen.id)

        yield* approvedTooLate(id, seen.id)
        expect(waitingPlan(yield* current(id))?.id).toBe(newer?.id)

        yield* Deferred.succeed(talk, undefined)
        yield* Deferred.succeed(step1, undefined)
        yield* idle(id)
      }),
    )
  })
})

describe("a plan proposed beside the running step, by run mode", () => {
  const modes: readonly (readonly [RunMode, boolean])[] = [
    ["manual", false],
    ["smart", true],
    ["auto", true],
    ["decider", true],
  ]
  for (const [mode, atOnce] of modes) {
    it(`on ${mode}, ${atOnce ? "applies at once with no hold" : "waits"}`, async () => {
      const step1 = Effect.runSync(Deferred.make<void>())
      const talk = Effect.runSync(Deferred.make<void>())
      await runFlowWithAgentLog([composer("work"), hearing(step1), conversation(talk)], (id) =>
        Effect.gen(function* () {
          yield* runningAndTalking(id, mode)
          yield* propose(id, { fate: "continue" })
          const proposed = yield* current(id)
          expect(proposed.midStep[0]?.outcome._tag).toBe(atOnce ? "Applied" : "Waiting")
          // Never a hold on manual, which stands at every gate; none where it applied.
          expect(proposed.holding).toBe(false)
          expect(proposed.state._tag).toBe("AgentWorking")
          yield* Deferred.succeed(talk, undefined)
          yield* until(id, allRead)
        }),
      )
    })
  }
})

/** The composer asked to rework the plan that waited — matched on what only that ask says. */
const reworking = (ambiguity: "none" | "a_lot" = "a_lot"): Turn => ({
  label: "rework",
  when: promptHas("sent your plan back to you to rework"),
  reply: reply.proposal(
    "Add a --json flag, reworked",
    [{ agent: "review", instruction: "Review the reworked flag." }],
    ambiguity,
  ),
})

const atPlanGate = (t: Trak): boolean => t.state._tag === "AwaitingProposal"

describe("a held step that finishes before its plan is approved", () => {
  it("stops at its gate; Approve accepts only the document and sends the plan back to the composer", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog(
      [
        composer("work"),
        hearing(step1),
        conversation(talk),
        reworking(),
        step(3, "review", ARTIFACT),
      ],
      (id, agentLog) =>
        Effect.gen(function* () {
          // Smart takes a plan with no ambiguity at once; this one is unsure, so it waits.
          yield* runningAndTalking(id, "smart")
          yield* propose(
            id,
            { fate: "interrupt", message: "Leave the config file alone." },
            "a_lot",
          )
          const waiting = waitingPlan(yield* current(id))
          expect(waiting?.held).toBe(true)
          yield* Deferred.succeed(talk, undefined)
          yield* until(id, allRead)

          yield* Deferred.succeed(step1, undefined)
          yield* until(id, atGate)
          // Smart would have taken this artifact; the plan's hold stopped it.
          expect((yield* current(id)).state).toMatchObject({ _tag: "AwaitingHuman", step: 1 })

          yield* act(id, 1, human.approve())
          const reworked = yield* current(id)
          // The document is kept, and the composer's fresh plan stands at the plan gate.
          expect(reworked.state._tag).toBe("AwaitingProposal")
          expect(tagged(yield* events(id), "WorkCommitted")).toBe(1)
          expect(reworked.midStep[0]?.outcome).toStrictEqual({ _tag: "Withdrawn", why: "replaced" })
          expect(reworked.holding).toBe(false)
          expect(reworked.plan?.steps.map(entryName)).toStrictEqual([
            "compose",
            "work",
            "compose",
            "review",
          ])
          expect(reworked.plan?.steps[2]).toMatchObject({
            why: { _tag: "Reworked", step: 1, plan: waiting?.id },
          })
          // Both returns share one session, so each names the compose entry it landed.
          expect(composerEntries(yield* events(id))).toStrictEqual([0, 2])
          // The interrupt was never sent: the step finished before the plan was approved.
          expect(reworked.messages).toStrictEqual([])

          // On the trak's one composer session, told the plan that waited and its spent fate.
          const requests = (yield* agentLog).requests
          const rework = requests.find(promptHas("sent your plan back to you to rework"))
          expect(rework?.resumeFrom).toBe(requests[0]?.sessionId)
          expect(rework?.prompt).toContain("Review the flag.")
          expect(rework?.prompt).toContain("Leave the config file alone.")
          expect(rework?.prompt).toContain("`1-work`")
          expect(requests.some(promptHas("artifact named `3-review`"))).toBe(false)

          // Approving the fresh plan enters it, and leaves the document alone.
          yield* act(id, 0, human.approve())
          yield* idle(id)
          expect((yield* agentLog).requests.some(promptHas("artifact named `3-review`"))).toBe(true)
          expect(tagged(yield* events(id), "HumanActed")).toBe(2)
          expect(
            (yield* agentLog).requests.filter(promptHas("artifact named `1-work`")),
          ).toHaveLength(1)
        }),
    )
  })

  it("on manual, the plan's own gate is the mode's: the rework waits there too", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog(
      [composer("work"), hearing(step1), conversation(talk), reworking("none")],
      (id) =>
        Effect.gen(function* () {
          yield* runningAndTalking(id)
          yield* propose(id, { fate: "continue" })
          yield* Deferred.succeed(talk, undefined)
          yield* until(id, allRead)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)

          yield* act(id, 1, human.approve())
          yield* until(id, atPlanGate)
          const after = yield* current(id)
          expect(after.midStep[0]?.outcome).toStrictEqual({ _tag: "Withdrawn", why: "replaced" })
          expect(waitingPlan(after)).toBeUndefined()
        }),
    )
  })
})

describe("a plan being reworked", () => {
  it("stays with the composer while the rework runs, and is withdrawn if the trak is archived first", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    const rework = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog(
      [
        composer("work"),
        hearing(step1),
        conversation(talk),
        { ...reworking(), until: Deferred.await(rework) },
      ],
      (id) =>
        Effect.gen(function* () {
          yield* runningAndTalking(id)
          yield* propose(id, { fate: "continue" })
          yield* Deferred.succeed(talk, undefined)
          yield* until(id, allRead)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)

          yield* (yield* Drives).start(id, approveStep)
          yield* until(id, composing)
          const composingNow = yield* current(id)
          expect(composingNow.midStep[0]?.outcome).toStrictEqual({ _tag: "Reworking" })

          yield* (yield* Drives).takeOver(id, archive)
          yield* Deferred.succeed(rework, undefined)
          yield* idle(id)
          expect((yield* current(id)).midStep[0]?.outcome).toStrictEqual({
            _tag: "Withdrawn",
            why: "left",
          })
        }),
    )
  })
})

describe("a waiting plan is withdrawn", () => {
  it("by a replan at the step's gate", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog(
      [composer("work"), hearing(step1), conversation(talk), askedAgain],
      (id) =>
        Effect.gen(function* () {
          yield* runningAndTalking(id)
          yield* propose(id, { fate: "continue" })
          yield* Deferred.succeed(talk, undefined)
          yield* until(id, allRead)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)
          yield* act(id, 1, human.replan("Smaller."))

          const after = yield* current(id)
          expect(after.midStep[0]?.outcome).toStrictEqual({ _tag: "Withdrawn", why: "replanned" })
          expect(after.holding).toBe(false)
        }),
    )
  })

  it("by the trak leaving the step some other way: archived at the step's gate", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog([composer("work"), hearing(step1), conversation(talk)], (id) =>
      Effect.gen(function* () {
        yield* runningAndTalking(id)
        yield* propose(id, { fate: "continue" })
        yield* Deferred.succeed(talk, undefined)
        yield* until(id, allRead)
        yield* Deferred.succeed(step1, undefined)
        yield* idle(id)
        yield* (yield* Drives).start(id, archive)
        yield* idle(id)

        const after = yield* current(id)
        expect(after.midStep[0]?.outcome).toStrictEqual({ _tag: "Withdrawn", why: "left" })
        expect(after.holding).toBe(false)
      }),
    )
  })

  it("by a replan pressed off the gate while the plan is being proposed", async () => {
    const talk = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog(
      [composer("work"), stepHangs(1, "work"), conversation(talk), askedAgain],
      (id) =>
        Effect.gen(function* () {
          yield* runningAndTalking(id)
          const turn = yield* turnRecorded(id)
          // Two drivers append at once: the composer's proposal, and a person's replan that
          // takes the drive over. Whichever lands first, no plan is left waiting or applied.
          yield* Effect.all([propose(id, { fate: "continue" }), replanOffGate(id, turn)], {
            concurrency: "unbounded",
          })
          yield* Deferred.succeed(talk, undefined)
          yield* idle(id)
          yield* until(id, allRead)

          const after = yield* current(id)
          expect(waitingPlan(after)).toBeUndefined()
          expect(after.midStep.every(notApplied)).toBe(true)
          expect(after.holding).toBe(false)
        }),
    )
  })
})

/** Wait until the agent has been asked `n` times — a turn the test holds has started. */
const asked = (log: Effect.Effect<AgentLog>, n: number) =>
  log.pipe(
    Effect.repeat({ until: (l) => l.requests.length >= n, schedule: Schedule.spaced("1 millis") }),
    Effect.timeout("20 seconds"),
    Effect.orDie,
  )

const created = (): Event => Events.trakCreated("Add a --json flag")
/** A trak born on a named agent, which no composer planned: it has no composer session. */
const openedWithWork = (): Event =>
  Events.trakOpenedWith(
    "Add a --json flag",
    Proposal.make({ title: "Look", steps: [{ agent: "work", instruction: "look" }] }),
  )
const isTalk = promptHas("## What the person said")
const returnedSession = (log: readonly Event[]) =>
  log.flatMap((e) => (e._tag === "ComposerReturned" ? [e.sessionId] : []))
const conversedSessions = (log: readonly Event[]) =>
  log.flatMap((e) => (e._tag === "ComposerConversed" ? [e.sessionId] : []))

describe("a Compose-bar message sent while the first composer turn runs", () => {
  it("waits for that turn's ending, and resumes the one session it recorded", async () => {
    const plan = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    Effect.runSync(Deferred.succeed(talk, undefined))
    await runFlowWithAgentLog(
      [{ ...composer("work"), until: Deferred.await(plan) }, conversation(talk)],
      (id, agentLog) =>
        Effect.gen(function* () {
          const drives = yield* Drives
          yield* drives.start(id, created)
          yield* until(id, composing)
          // The composer turn has started, so it holds the composer permit.
          yield* asked(agentLog, 1)
          yield* say(id, SAID)

          yield* Deferred.succeed(plan, undefined)
          yield* until(id, allRead)
          yield* idle(id)

          const log = yield* events(id)
          const [first] = returnedSession(log)
          expect(first).toBeDefined()
          // The conversation read the session the composer turn recorded, never a fresh one.
          const talked = (yield* agentLog).requests.find(isTalk)
          expect(talked?.resumeFrom).toBe(first)
          expect(conversedSessions(log)).toStrictEqual([first])
          expect((yield* current(id)).composerSession).toBe(first)
        }),
    )
  })
})

describe("a conversation turn that fails before its session starts", () => {
  it("names no session on a trak with none, and the next composer turn starts fresh", async () => {
    const step0 = Effect.runSync(Deferred.make<void>())
    await runFlowWithAgentLog(
      [
        { ...step(0, "work", ARTIFACT), until: Deferred.await(step0) },
        failsToStartOn(/## What the person said/, "the CLI is not installed"),
        { label: "talk again", when: isTalk, reply: "Here now." },
      ],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* (yield* Drives).start(id, openedWithWork)
          yield* until(id, working)
          yield* say(id, SAID)
          yield* until(id, allRead)
          const failed = yield* current(id)
          expect(failed.composerSession).toBeUndefined()
          expect(conversedSessions(yield* events(id))).toStrictEqual([undefined])

          yield* say(id, "Are you there?")
          yield* until(id, allRead)
          const talks = (yield* agentLog).requests.filter(isTalk)
          expect(talks.map(resumedFrom)).toStrictEqual([undefined, undefined])
          expect((yield* current(id)).composerSession).toBe(talks[1]?.sessionId)
          yield* Deferred.succeed(step0, undefined)
          yield* idle(id)
        }),
    )
  })
})

describe("a waiting plan withdrawn by a reconsult the step raises", () => {
  it("is withdrawn as `reconsulted`, lifts no hold it never set, and the reconsult resumes the one session", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    const raises: Turn = {
      ...step(1, "work", reply.raising("done", ["we should also update the README"])),
      until: Deferred.await(step1),
    }
    await runFlowWithAgentLog(
      [composer("work"), raises, conversation(talk), askedAgain],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* runningAndTalking(id)
          yield* propose(id, { fate: "continue" })
          expect(waitingPlan(yield* current(id))).toBeDefined()
          yield* Deferred.succeed(talk, undefined)
          yield* until(id, allRead)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)
          // On manual the finished step stops at its gate, and accepting it is what sends
          // the raised requirement to the composer.
          expect((yield* current(id)).state._tag).toBe("AwaitingHuman")
          yield* act(id, 1, human.approve())

          const after = yield* current(id)
          expect(after.midStep[0]?.outcome).toStrictEqual({
            _tag: "Withdrawn",
            why: "reconsulted",
          })
          expect(after.holding).toBe(false)
          const requests = (yield* agentLog).requests
          const again = requests.find(promptHas("## Asked again"))
          expect(again?.resumeFrom).toBe(requests[0]?.sessionId)
        }),
    )
  })
})

/**
 * What a clone records and a `git init` does not: which branch `origin` points at —
 * `hand-off.test.ts`'s, so an Open has a default branch to cut from.
 */
const withDefaultBranch = (repoDir: string): void => {
  git(repoDir, "update-ref", "refs/remotes/origin/main", "main")
  git(repoDir, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main")
}

/** The composer's `propose_hand_off` call, and the hand-off it left on the trak. */
const proposedHandOff = (id: TrakId) =>
  Effect.gen(function* () {
    const answered = yield* composerToolCall(id, COMPOSER_SIDE, "propose_hand_off", {
      arguments: { description: "Fix the README's install section." },
    }).pipe(Effect.orDie)
    expect(answered?.isError).toBe(false)
    const trak = yield* current(id)
    const hand = trak.handOffProposals[0]
    if (hand === undefined) return yield* Effect.die("no hand-off proposed")
    return { trak, hand }
  })

/** The traks born from this one's hand-offs. */
const bornFrom = (id: TrakId) =>
  Effect.gen(function* () {
    const store = yield* Store
    const ids = yield* store.list().pipe(Effect.orDie)
    const traks = yield* Effect.forEach(ids, current)
    return traks.filter((t) => t.handedOffFrom === id)
  })

const tagOf = (a: HandOffAnswer): HandOffAnswer["_tag"] => a._tag
const isDecided = (a: HandOffAnswer): boolean => a._tag === "Decided"
const acted = (a: HandOffAnswer): boolean => a._tag !== "Decided"

describe("two presses on one proposed hand-off at once", () => {
  it("two Opens open one trak, and the second is refused", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await onGit.runFlowWithAgentLog(
      [composer("work"), hearing(step1), conversation(talk), composer("work")],
      (id, _agent, _checks, repoDir) =>
        Effect.gen(function* () {
          withDefaultBranch(repoDir)
          yield* runningAndTalking(id)
          const { trak, hand } = yield* proposedHandOff(id)
          // Both presses decide on the same read, as two requests do.
          const answers = yield* Effect.all(
            [
              openHandOff(trak, hand, PERSON).pipe(Effect.orDie),
              openHandOff(trak, hand, PERSON).pipe(Effect.orDie),
            ],
            { concurrency: "unbounded" },
          )
          expect(answers.map(tagOf).toSorted()).toStrictEqual(["Decided", "Opened"])
          const born = yield* bornFrom(id)
          expect(born).toHaveLength(1)
          expect((yield* current(id)).handOffProposals[0]?.outcome).toStrictEqual({
            _tag: "Opened",
            trak: born[0]?.id,
          })
          yield* Deferred.succeed(talk, undefined)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)
        }),
    )
  })

  it("opens on `main` where origin holds it but names no default branch", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await onGit.runFlowWithAgentLog(
      [composer("work"), hearing(step1), conversation(talk), composer("work")],
      (id, _agent, _checks, repoDir) =>
        Effect.gen(function* () {
          // `origin` holds `main`, and `origin/HEAD` was never set.
          addOrigin(repoDir)
          yield* runningAndTalking(id)
          const { trak, hand } = yield* proposedHandOff(id)
          const answer = yield* openHandOff(trak, hand, PERSON).pipe(Effect.orDie)
          expect(answer._tag).toBe("Opened")
          yield* Deferred.succeed(talk, undefined)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)
        }),
    )
  })

  it("an Open beside a Keep: one wins, and a trak is born only if the Open did", async () => {
    const step1 = Effect.runSync(Deferred.make<void>())
    const talk = Effect.runSync(Deferred.make<void>())
    await onGit.runFlowWithAgentLog(
      [composer("work"), hearing(step1), conversation(talk), composer("work")],
      (id, _agent, _checks, repoDir) =>
        Effect.gen(function* () {
          withDefaultBranch(repoDir)
          yield* runningAndTalking(id)
          const { trak, hand } = yield* proposedHandOff(id)
          const answers = yield* Effect.all(
            [openHandOff(trak, hand, PERSON).pipe(Effect.orDie), keepHandOff(id, hand.id, PERSON)],
            { concurrency: "unbounded" },
          )
          const won = answers.find(acted)
          expect(answers.filter(isDecided)).toHaveLength(1)
          const outcome = (yield* current(id)).handOffProposals[0]?.outcome
          expect(outcome?._tag).toBe(won?._tag)
          expect(yield* bornFrom(id)).toHaveLength(won?._tag === "Opened" ? 1 : 0)
          yield* Deferred.succeed(talk, undefined)
          yield* Deferred.succeed(step1, undefined)
          yield* idle(id)
        }),
    )
  })
})
