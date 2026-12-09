import { describe, expect, it } from "vitest"
import type { EventDto, TrakDetailDto } from "../../../api/types"
import {
  makeAgentReturned,
  makeAgentStep,
  makeComposeEntry,
  makeComposerReturned,
  makeDetail,
  makePlan,
  makeSession,
  makeSpawned,
  makeTool,
  makeTrakCreated,
} from "../../../fixtures"
import { familyBands } from "../family/family"
import { oneSessionLog, oneSessionPlan, oneSessionTranscript } from "../family/oneSession.fixtures"
import { composeThread, raisedLine, rowSpan } from "./thread"

const log: readonly EventDto[] = [
  makeTrakCreated({ description: "export a transcript" }),
  makeComposerReturned({
    sessionId: "s-plan",
    output: {
      type: "proposal",
      title: "Export a transcript",
      steps: [makeAgentStep({ agent: "build", instruction: "do the thing" })],
    },
  }),
  makeAgentReturned({
    step: 1,
    sessionId: "s-1",
    output: { type: "questions", questions: [{ question: "Which format?", options: [] }] },
  }),
]

const transcript = [
  makeSpawned({ pid: 1, position: "composer" }),
  makeSession({ id: "s-plan", position: "composer" }),
  makeSpawned({ pid: 2, position: 1 }),
  makeSession({ id: "s-1", position: 1 }),
  makeTool({ name: "Read", position: 1, at: 1_000 }),
  makeTool({ name: "Edit", position: 1, at: 61_000 }),
]

const plan = makePlan({
  title: "Export a transcript",
  steps: [
    makeComposeEntry(),
    makeAgentStep({ agent: "build", instruction: "do the thing" }),
    makeAgentStep({ agent: "review", instruction: "check it" }),
  ],
})

const trakIn = (state: TrakDetailDto["state"]): TrakDetailDto =>
  makeDetail({ id: "t-1", state, plan, log: [...log], transcript: [...transcript] })

const threadIn = (state: TrakDetailDto["state"]) =>
  composeThread(familyBands(trakIn(state), new Map(), [], 0))

describe("composeThread", () => {
  it("lays the plan's positions out in order, without the ending", () => {
    const thread = threadIn({ _tag: "AgentWorking", step: 2 })
    expect(thread.map((item) => item.spot.row.kind)).toEqual(["compose", "step", "step"])
  })

  it("pins the position at work, and only that one", () => {
    const thread = threadIn({ _tag: "AgentWorking", step: 2 })
    expect(thread.map((item) => item.pinned)).toEqual([false, false, true])
  })

  it("hangs what each position filed under it, settled once the trak moved on", () => {
    const [compose, build, review] = threadIn({ _tag: "AgentWorking", step: 2 })
    expect(compose?.raised.map((r) => [r._tag, r.owed])).toEqual([["Composer", false]])
    expect(build?.raised.map((r) => [r._tag, r.owed])).toEqual([["Step", false]])
    expect(review?.raised).toEqual([])
  })

  it("leaves the newest thing open while its position is at the gate", () => {
    const [, build] = threadIn({ _tag: "AwaitingHuman", step: 1, kind: "answers" })
    expect(build?.raised.map((r) => r.owed)).toEqual([true])
  })
})

describe("raisedLine", () => {
  it("folds a plan to its title and a question to its count", () => {
    const [compose, build] = threadIn({ _tag: "AgentWorking", step: 2 })
    expect(compose?.raised.map(raisedLine)).toEqual(["Proposed a plan · Export a transcript"])
    expect(build?.raised.map(raisedLine)).toEqual(["Asked 1 question"])
  })
})

describe("rowSpan", () => {
  it("runs from the first stamped line to the last", () => {
    const [, build] = threadIn({ _tag: "AgentWorking", step: 2 })
    expect(build === undefined ? undefined : rowSpan(build.spot.row)).toEqual({
      from: 1_000,
      to: 61_000,
    })
  })

  it("is nothing for a position that has not run", () => {
    const [, , review] = threadIn({ _tag: "AgentWorking", step: 2 })
    expect(review === undefined ? undefined : rowSpan(review.spot.row)).toBeUndefined()
  })
})

/**
 * Every composer turn on a trak resumes one session, so what each compose position raised
 * is read off the endings its own returns wrote — and the reworked plan's gate is its own.
 */
describe("composeThread, with every composer turn on one session", () => {
  const thread = composeThread(
    familyBands(
      makeDetail({
        id: "t-1",
        state: { _tag: "AwaitingProposal" },
        plan: oneSessionPlan,
        log: [...oneSessionLog],
        transcript: [...oneSessionTranscript],
      }),
      new Map(),
      [],
      0,
    ),
  )
  const composes = thread.filter((item) => item.spot.row.kind !== "step")

  it("hangs each proposal under the compose position that filed it", () => {
    expect(composes.map((item) => item.raised.map(raisedLine))).toEqual([
      ["Proposed a plan · Export a transcript"],
      ["Proposed a plan · Add the cache"],
      ["Proposed a plan · Write the docs"],
    ])
  })

  it("leaves only the reworked plan owed, at its own gate", () => {
    expect(composes.map((item) => item.raised.map((r) => r.owed))).toEqual([
      [false],
      [false],
      [true],
    ])
  })
})
