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
  makeAgentReturned,
  makeHumanActed,
  makeMidStepPlan,
  makeMidStepProposed,
  makePlan,
  makeSession,
  makeSpawned,
  makeStopped,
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
      makeComposerAsked({
        id: "m-1",
        message: "what about offline?",
        at: 1_500,
      }),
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
      makeText({
        text: "Offline is out of scope here",
        position: "composer",
        at: 2_100,
      }),
    ],
    midStep: [makeMidStepPlan({ id: "p-1", step: 1 })],
    handOffProposals: [makeHandOffProposal({ id: "h-1" })],
    ...over,
  })

const placed = (trak: TrakDetailDto) => {
  const thread = composeThread(familyBands(trak, new Map(), [], 0))
  const by = talkByItem(thread, trak, standingIndex(thread))
  const talk = new Map([...by].map(([at, said]) => [at, said.map((p) => p.talk)]))
  return { thread, talk }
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

  /** The log's words win over the transcript's, so a reload draws what the turn said. */
  it("draws a conversation reply from the log where the log carries its words", () => {
    const trak = talking({
      log: [
        makeTrakCreated({ at: 10 }),
        makeComposerReturned({ sessionId: "s-c", at: 100 }),
        makeComposerAsked({
          id: "m-1",
          message: "what about offline?",
          at: 1_500,
        }),
        makeComposerConversed({
          sessionId: "s-c",
          read: ["m-1"],
          text: "Offline is a later trak.",
          at: 2_200,
        }),
      ],
      midStep: [],
      handOffProposals: [],
    })
    const { thread, talk } = placed(trak)
    const build = thread.findIndex((item) => item.spot.row.title === "build")
    const reply = talk.get(build)?.find((t) => t._tag === "Replied")
    expect(reply?._tag === "Replied" && reply.text).toBe("Offline is a later trak.")
  })

  /** A prose answer on the composer's own drive, and the person's reply at its gate, are
   *  talk — not a card raised for a decision. */
  it("draws the composer's prose answer and the chat that replied to it as talk", () => {
    const trak = makeDetail({
      id: "t-1",
      state: { _tag: "AwaitingComposerChat" },
      plan: undefined,
      log: [
        makeTrakCreated({ at: 10 }),
        makeComposerReturned({
          sessionId: "s-c",
          output: { type: "message", text: "It lives in src/parse." },
          at: 100,
        }),
        makeHumanActed({
          step: 0,
          action: { _tag: "Chat", message: "then plan a fix" },
          toComposer: true,
          at: 200,
        }),
        makeComposerReturned({
          sessionId: "s-c",
          output: { type: "message", text: "Do you want tests too?" },
          at: 300,
        }),
      ],
      transcript: [],
    })
    const { talk } = placed(trak)
    const all = [...talk.values()].flat()
    expect(
      all.map((t) => (t._tag === "Asked" ? t.message : t._tag === "Replied" ? t.text : "")),
    ).toEqual(["It lives in src/parse.", "then plan a fix", "Do you want tests too?"])
  })
})

describe("talk typed at rest", () => {
  /** What a person typed at rest is their words on the thread; the engine's own re-entry is not. */
  it("draws a re-entry a person typed as their words, and not the engine's", () => {
    const trak = talking({
      log: [
        makeTrakCreated({ at: 10 }),
        makeComposerReturned({ sessionId: "s-c", at: 100 }),
        {
          _tag: "Reentered",
          what: "Does it cover the offline case?",
          at: 1_500,
        },
        {
          _tag: "Reentered",
          what: "https://example.test/pull/1",
          cause: { _tag: "Conflict" },
          at: 1_600,
        },
      ],
      midStep: [],
      handOffProposals: [],
    })
    const asked = [...placed(trak).talk.values()]
      .flat()
      .flatMap((t) => (t._tag === "Asked" ? [t.message] : []))
    expect(asked).toEqual(["Does it cover the offline case?"])
  })
})

/**
 * Who a chat was said to is the engine's `toComposer`, never what ended next. These two
 * orderings are the ones a guess from the next ending gets wrong, each way round.
 */
describe("who a chat in the thread was said to", () => {
  const words = (trak: TrakDetailDto): readonly (string | undefined)[] =>
    [...placed(trak).talk.values()]
      .flat()
      .map((t) => (t._tag === "Asked" ? t.message : t._tag === "Replied" ? t.text : undefined))

  it("keeps a composer chat whose turn was stopped and a step's return came next", () => {
    const trak = makeDetail({
      id: "t-1",
      state: { _tag: "AgentWorking", step: 1 },
      plan,
      log: [
        makeTrakCreated({ at: 10 }),
        makeComposerReturned({ sessionId: "s-c", at: 100 }),
        makeHumanActed({
          step: 0,
          action: { _tag: "Chat", message: "name the step by its instruction" },
          toComposer: true,
          at: 200,
        }),
        makeStopped({ at: 300 }),
        makeHumanActed({
          step: 0,
          action: { _tag: "Approve" },
          toComposer: true,
          at: 400,
        }),
        makeAgentReturned({ step: 1, at: 500 }),
      ],
      transcript: [],
    })
    expect(words(trak)).toEqual(["name the step by its instruction"])
  })

  it("leaves out a step chat whose turn a mid-turn replan cut, though the composer ended next", () => {
    const trak = makeDetail({
      id: "t-1",
      state: { _tag: "AwaitingProposal" },
      plan,
      log: [
        makeTrakCreated({ at: 10 }),
        makeComposerReturned({ sessionId: "s-c", at: 100 }),
        makeHumanActed({
          step: 1,
          action: { _tag: "Chat", message: "keep it small" },
          at: 200,
        }),
        makeHumanActed({
          step: 1,
          action: { _tag: "Replan", reason: "rethink the plan" },
          sessionId: "s-1",
          at: 300,
        }),
        makeComposerReturned({ sessionId: "s-c", at: 400 }),
      ],
      transcript: [],
    })
    expect(words(trak)).not.toContain("keep it small")
  })
})
