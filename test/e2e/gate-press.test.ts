// A press names the gate it answers, through the route that takes it.
//
// Every press that answers a gate carries `gate`, the log index of the event that parked
// the trak there. The theme is the two halves of that: a press made against a gate the
// trak has since left is refused with the log left as it was, and an append that leaves
// the trak at the same gate does not move what a press has to name.

import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { toWeb, type HttpServerResponse } from "@effect/platform/HttpServerResponse"
import { RefusalDto } from "@orkestra/shared/dto/common"
import { TrakDetailDto } from "@orkestra/shared/dto/trak"
import { SessionId } from "../../src/agent/types/session.js"
import { actionRoutes } from "../../src/app/routes/actions.js"
import { trakRoutes } from "../../src/app/routes/trak.js"
import { BranchName, CommitSha, WorktreePath } from "../../src/vcs/index.js"
import { type Event, Events } from "../../src/workflow/domain/event.js"
import { Actions } from "../../src/workflow/domain/human-action.js"
import { proposal } from "../../src/workflow/domain/outputs/proposal.js"
import { type TrakId, waitingPlan } from "../../src/workflow/domain/trak.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { Store } from "../../src/workflow/ports/store.js"
import { runFlow } from "../support/flow.js"
import { mount } from "../support/http.js"
import { idle } from "../support/scenario.js"
import { seedLog } from "../support/seed.js"

const { get, post } = mount(actionRoutes, trakRoutes)

const SID = SessionId.make("00000000-0000-4000-8000-000000000001")
const PLAN = proposal("one", [{ agent: "plan", instruction: "Plan it." }])

/**
 * Parked at the plan gate twice: first by the event at index 2, then — after a chat at
 * that gate brought a second proposal — by the event at index 4.
 */
const PARKED_TWICE = [
  Events.trakCreated("d"),
  Events.worktreeReady({
    path: WorktreePath.make("/tmp/wt"),
    branch: BranchName.make("trak/t"),
    base: CommitSha.make("base000"),
  }),
  Events.composerReturned(SID, PLAN),
  Events.humanActed(0, Actions.chat("smaller")),
  Events.composerReturned(SID, PLAN),
]
const FIRST_GATE = 2
const SECOND_GATE = 4

/**
 * Past the plan gate at index 2: step 1 running, and a mid-step plan beside it that would
 * stop the step — the plan a gate's Approve arriving late must not carry out.
 */
const RUNNING_BESIDE_A_PLAN = [
  ...PARKED_TWICE.slice(0, 3),
  Events.humanActed(0, Actions.approve()),
  Events.conditionsMet(1, []),
  Events.midStepProposed("p1", 1, PLAN, { fate: "stop", instruction: "Redo it." }, SID),
]

/** One of each press that answers a gate, every one naming the first gate. */
const STALE_PRESSES = [
  { action: "approve", gate: FIRST_GATE },
  { action: "answer", gate: FIRST_GATE, answers: ["yes"] },
  { action: "permit", gate: FIRST_GATE, granted: true },
  { action: "server", gate: FIRST_GATE, connected: true },
  { action: "skip", gate: FIRST_GATE },
]

/** A note, a mode that still stands at the plan gate, and a message held for the next turn. */
const INERT = [
  Events.noteChanged(1, "keep it small"),
  Events.modeChanged("smart"),
  Events.messageWaiting("w1", "and the docs"),
]

const approved = (e: Event): boolean => e._tag === "HumanActed" && e.action._tag === "Approve"

const eventsOf = (id: TrakId) => Effect.flatMap(Store, (store) => store.events(id))

const bodyOf = (response: HttpServerResponse) =>
  Effect.promise(async (): Promise<unknown> => {
    const parsed: unknown = JSON.parse(await toWeb(response).text())
    return parsed
  })

/** The parked state's `gate` as the trak's page reads it. */
const gateOnWire = (id: TrakId) =>
  Effect.gen(function* () {
    const detail = Schema.decodeUnknownSync(TrakDetailDto)(yield* bodyOf(yield* get(`/${id}`)))
    return "gate" in detail.state ? detail.state.gate : undefined
  })

const seeded = (id: TrakId) => Effect.flatMap(Store, (store) => seedLog(store, id, PARKED_TWICE))

describe("a press naming a gate the trak has left", () => {
  it("is refused GateMoved for every press that answers a gate, and nothing is appended", async () => {
    await runFlow([], (id) =>
      Effect.gen(function* () {
        yield* seeded(id)
        expect(yield* gateOnWire(id)).toBe(SECOND_GATE)
        const before = (yield* eventsOf(id)).length
        for (const press of STALE_PRESSES) {
          const response = yield* post(id, "act", press)
          expect(response.status).toBe(409)
          expect(Schema.decodeUnknownSync(RefusalDto)(yield* bodyOf(response))).toStrictEqual({
            _tag: "GateMoved",
          })
        }
        expect(yield* eventsOf(id)).toHaveLength(before)
      }),
    )
  })

  it("is refused GateMoved off every gate, leaving a waiting mid-step plan waiting", async () => {
    await runFlow([], (id) =>
      Effect.gen(function* () {
        yield* seedLog(yield* Store, id, RUNNING_BESIDE_A_PLAN)
        const before = yield* eventsOf(id)
        expect(replayHistory(id, before).state._tag).toBe("AgentWorking")
        for (const press of STALE_PRESSES) {
          const response = yield* post(id, "act", press)
          expect(response.status).toBe(409)
          expect(Schema.decodeUnknownSync(RefusalDto)(yield* bodyOf(response))).toStrictEqual({
            _tag: "GateMoved",
          })
        }
        const after = yield* eventsOf(id)
        expect(after).toHaveLength(before.length)
        expect(waitingPlan(replayHistory(id, after))?.outcome._tag).toBe("Waiting")
      }),
    )
  })

  // A body naming no gate is the schema's to refuse, before the route runs — `dto.test.ts`.
  it("refuses a mid-step plan's approval, which names no gate, for the plan rather than the body", async () => {
    await runFlow([], (id) =>
      Effect.gen(function* () {
        yield* seeded(id)
        const midStep = yield* post(id, "act", { action: "approve", midStep: "m1" })
        expect(midStep.status).toBe(409)
        expect(Schema.decodeUnknownSync(RefusalDto)(yield* bodyOf(midStep))).toStrictEqual({
          _tag: "GateMoved",
        })
      }),
    )
  })
})

describe("an append that leaves the trak at its gate", () => {
  it("keeps the gate a press names, so a note, a mode change and a held message refuse nothing", async () => {
    await runFlow([], (id) =>
      Effect.gen(function* () {
        yield* seeded(id)
        yield* seedLog(yield* Store, id, INERT)
        expect(yield* gateOnWire(id)).toBe(SECOND_GATE)
        const response = yield* post(id, "act", { action: "approve", gate: SECOND_GATE })
        expect(response.status).toBe(202)
        yield* idle(id)
        expect((yield* eventsOf(id)).some(approved)).toBe(true)
      }),
    )
  })
})
