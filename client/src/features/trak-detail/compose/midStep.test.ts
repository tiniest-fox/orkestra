import { describe, expect, it } from "vitest"
import { makeMidStepPlan } from "../../../fixtures"
import { midStepFace, runningWords } from "./midStep"

describe("midStepFace", () => {
  it("is the decision only while it waits beside its step running", () => {
    const plan = makeMidStepPlan({ outcome: "waiting" })
    expect(midStepFace(plan, "running", "build")).toEqual({ _tag: "Open" })
    expect(midStepFace(plan, "gate", "build")).toEqual({
      _tag: "Line",
      line: "Plan waiting on build · back to the orchestrator with its document when you approve",
    })
  })

  it("says where the plan went once the step's document was approved", () => {
    expect(midStepFace(makeMidStepPlan({ outcome: "reworking" }), "done", "build")).toEqual({
      _tag: "Line",
      line: "Plan proposed · back with the orchestrator, with build's document",
    })
    expect(
      midStepFace(makeMidStepPlan({ outcome: "withdrawn", why: "replaced" }), "done", "build"),
    ).toEqual({ _tag: "Line", line: "Plan proposed · replaced by the reworked plan below" })
  })

  it("says what approving did to the step", () => {
    const plan = makeMidStepPlan({
      outcome: "applied",
      running: { fate: "interrupt", message: "add the leak check" },
    })
    expect(midStepFace(plan, "running", "build")).toEqual({
      _tag: "Line",
      line: "Plan approved · build was sent a message",
    })
  })
})

describe("runningWords", () => {
  it("says what a stop throws away, in the bad tone, while the step runs", () => {
    const plan = makeMidStepPlan({ running: { fate: "stop", instruction: "start over" } })
    expect(runningWords(plan, "running", "build", "6m 12s")).toEqual({
      text: "Running now · stops and reruns · 6m 12s of work is lost",
      tone: "bad",
      spent: false,
    })
  })

  it("marks the fate spent once the step finished first", () => {
    const plan = makeMidStepPlan({ running: { fate: "interrupt", message: "hi" } })
    expect(runningWords(plan, "gate", "build", undefined)).toEqual({
      text: "build finished first · this message was not sent",
      tone: "neutral",
      spent: true,
    })
  })
})
