import { describe, expect, it } from "vitest"
import type { TrakDetailDto } from "../../../api/types"
import {
  makeAgentStep,
  makeComposeEntry,
  makeComposerAsked,
  makeComposerConversed,
  makeComposerReturned,
  makeDetail,
  makeHandOffProposal,
  makeHandOffProposed,
  makeMidStepPlan,
  makeMidStepProposed,
  makePlan,
  makeSession,
  makeSpawned,
  makeText,
  makeTool,
  makeTrakCreated,
} from "../../../fixtures"
import { familyBands } from "../family/family"
import { talkByItem } from "./talk"
import { composeThread, standingIndex } from "./thread"

const plan = makePlan({
  steps: [
    makeComposeEntry(),
    makeAgentStep({ agent: "build", instruction: "do the thing" }),
    makeAgentStep({ agent: "review", instruction: "check it" }),
  ],
})

/** A trak whose step 1 runs while the person talks to the composer on its one session. */
const talking = (over: Partial<TrakDetailDto> = {}): TrakDetailDto =>
  makeDetail({
    id: "t-1",
    state: { _tag: "AgentWorking", step: 1 },
    plan,
    log: [
      makeTrakCreated({ at: 10 }),
      makeComposerReturned({ sessionId: "s-c", at: 100 }),
      makeComposerAsked({ id: "m-1", message: "what about offline?", at: 1_500 }),
      makeMidStepProposed({ id: "p-1", step: 1, at: 2_150 }),
      makeComposerConversed({ sessionId: "s-c", read: ["m-1"], at: 2_200 }),
      makeHandOffProposed({ id: "h-1", at: 2_300 }),
    ],
    transcript: [
      makeSpawned({ pid: 1, position: "composer", at: 50 }),
      makeSession({ id: "s-c", position: "composer", at: 50 }),
      makeText({ text: "Here is the plan", position: "composer", at: 90 }),
      makeSpawned({ pid: 2, position: 1, at: 1_000 }),
      makeSession({ id: "s-1", position: 1, at: 1_000 }),
      makeTool({ name: "Read", position: 1, at: 1_100 }),
      makeSpawned({ pid: 3, position: "composer", at: 2_000 }),
      makeSession({ id: "s-c", position: "composer", at: 2_000 }),
      makeText({ text: "Offline is out of scope here", position: "composer", at: 2_100 }),
    ],
    midStep: [makeMidStepPlan({ id: "p-1", step: 1 })],
    handOffProposals: [makeHandOffProposal({ id: "h-1" })],
    ...over,
  })

const placed = (trak: TrakDetailDto) => {
  const thread = composeThread(familyBands(trak, new Map(), [], 0))
  return { thread, talk: talkByItem(thread, trak, standingIndex(thread)) }
}

describe("talkByItem", () => {
  it("hangs what was said beside the running step under it, a reply above what it filed", () => {
    const { thread, talk } = placed(talking())
    const build = thread.findIndex((item) => item.spot.row.title === "build")
    expect(talk.get(build)?.map((t) => t._tag)).toEqual(["Asked", "Replied", "Plan", "HandOff"])
    const reply = talk.get(build)?.find((t) => t._tag === "Replied")
    expect(reply?._tag === "Replied" && reply.text).toBe("Offline is out of scope here")
  })

  it("keeps the conversation turn off the composer's own row", () => {
    const { thread } = placed(talking())
    expect(thread[0]?.spot.row.turns).toHaveLength(1)
  })

  it("marks a message no conversation turn has read as waiting", () => {
    const trak = talking({
      log: [
        makeTrakCreated({ at: 10 }),
        makeComposerReturned({ sessionId: "s-c", at: 100 }),
        makeComposerAsked({ id: "m-2", at: 1_500 }),
      ],
      composerMessages: [{ id: "m-2", message: "what about offline?" }],
      midStep: [],
      handOffProposals: [],
    })
    const { thread, talk } = placed(trak)
    const build = thread.findIndex((item) => item.spot.row.title === "build")
    const asked = talk.get(build)?.[0]
    expect(asked?._tag === "Asked" && asked.waiting).toBe(true)
  })
})
