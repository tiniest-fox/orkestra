import { describe, expect, it } from "vitest"
import type { TrakStateDto } from "../../api/types"
import { makeParent, makeTrak, makeWaiting } from "../../fixtures"
import { earlyCard } from "./earlyCard"

const card = (state: TrakStateDto, over: Parameters<typeof makeTrak>[0] = {}) =>
  earlyCard(makeTrak({ state, running: false, branchMoved: true, ...over }), "unknown")

const gate = (kind: Extract<TrakStateDto, { _tag: "AwaitingHuman" }>["kind"]): TrakStateDto => ({
  _tag: "AwaitingHuman",
  gate: 3,
  step: 1,
  kind,
  filed: true,
})

describe("the card a trak opened early ends with", () => {
  it("draws Approve and Recompose where a step filed its work", () => {
    const review = { kind: "review", head: "Filed its work", recompose: true }
    expect(card(gate("approval"))).toEqual(review)
    expect(card(gate("checks"))).toEqual(review)
  })

  it("draws Approve alone at the plan gate, which takes no recompose", () => {
    expect(card({ _tag: "AwaitingProposal", gate: 1 })).toEqual({
      kind: "review",
      head: "Plan needs approval",
      recompose: false,
    })
  })

  it("draws the questions whoever asked them", () => {
    expect(card(gate("answers"))).toEqual({ kind: "questions", head: "Has questions" })
    expect(card({ _tag: "AwaitingComposerAnswers", gate: 1 })).toEqual({
      kind: "questions",
      head: "The composer has questions",
    })
  })

  it("draws none at a gate whose presses the loaded page keeps elsewhere", () => {
    for (const kind of ["stuck", "conversation", "permission"] as const)
      expect(card(gate(kind))).toBeUndefined()
    expect(
      card({ _tag: "AwaitingHuman", gate: 3, step: 1, kind: "approval" }),
      "nothing is filed to approve",
    ).toBeUndefined()
    expect(card({ _tag: "AwaitingComposerChat", gate: 1 })).toBeUndefined()
  })

  it("says a trak stopped, whether the engine wrote it or its process went away", () => {
    const failed: TrakStateDto = { _tag: "Failed", error: "x", kind: "agent" }
    expect(card(failed)).toMatchObject({ kind: "stopped", words: { head: "the agent gave up" } })
    expect(card({ _tag: "AgentWorking", step: 1 })).toMatchObject({ kind: "stopped" })
    expect(card(failed, { running: true })).toBeUndefined()
    expect(card(failed, { level: "ask" })).toBeUndefined()
  })

  it("offers a merge only where there is something to merge", () => {
    const finished: TrakStateDto = { _tag: "Finished" }
    expect(card(finished)).toMatchObject({ kind: "finished", merge: true })
    expect(card(finished, { branchMoved: false })).toMatchObject({ merge: false })
    const row = makeTrak({ state: finished, branchMoved: true })
    expect(earlyCard(row, "merged")).toMatchObject({ merge: false })
    expect(earlyCard(row, "open")).toMatchObject({ merge: true })
    expect(
      earlyCard({ ...row, parent: makeParent() }, "merged"),
      "a child lands in its parent whatever the forge says",
    ).toMatchObject({ merge: true })
    expect(card(finished, { waiting: makeWaiting() })).toMatchObject({ kind: "finished" })
    expect(card({ _tag: "Failed", error: "x", kind: "merge" })).toMatchObject({
      kind: "finished",
      merge: true,
    })
  })

  it("draws none while something works, and none once the trak is over", () => {
    const working: readonly TrakStateDto[] = [
      { _tag: "Preparing" },
      { _tag: "Composing" },
      { _tag: "AgentWorking", step: 1 },
      { _tag: "Stopping", step: 1 },
      { _tag: "CheckRunning", step: 1 },
      { _tag: "ConditionRunning", step: 1 },
      { _tag: "HandingOff", step: 1 },
      { _tag: "Spawning", step: 1 },
      { _tag: "Joining", step: 1 },
      { _tag: "Committing", step: 1 },
      { _tag: "Effecting", step: 1 },
      { _tag: "Integrating" },
      { _tag: "Abandoning", reason: "x" },
      { _tag: "Merging" },
      { _tag: "Closing" },
    ]
    for (const state of working)
      expect([state._tag, card(state, { running: true })]).toEqual([state._tag, undefined])
    const still: readonly TrakStateDto[] = [
      { _tag: "AwaitingChildren", step: 1 },
      { _tag: "Closed" },
      { _tag: "Merged", sha: "abc" },
      { _tag: "Abandoned", reason: "x" },
    ]
    for (const state of still) expect([state._tag, card(state)]).toEqual([state._tag, undefined])
  })
})
