/**
 * What a plan the composer proposed while a step ran says about itself on the Compose
 * thread: whether it is the decision now, and otherwise the one line it folds to.
 *
 * **It is the decision only while it waits beside its step running.** Once that step
 * finishes first, the step's own gate is the decision: approving the document sends this
 * plan back to the composer, which files a fresh one at the ordinary plan gate. So from
 * then on this plan is history, and says where it went.
 */

import type { MidStepPlanDto, RunningFateDto } from "../../../api/types"
import type { Tone } from "../../../format/tone"
import type { StepStatus } from "../family/planView"

/** The plan open with its Approve, or folded to a line. */
export type MidStepFace =
  | { readonly _tag: "Open" }
  | { readonly _tag: "Line"; readonly line: string }

const withdrawn = (why: MidStepPlanDto["why"], name: string): string => {
  switch (why) {
    case "replaced":
      return "Plan proposed · replaced by the reworked plan below"
    case "replanned":
      return "Plan withdrawn · a replan was asked for"
    case "reconsulted":
      return `Plan withdrawn · ${name} sent the plan back`
    case "left":
      return `Plan withdrawn · the trak left ${name}`
    case undefined:
      return "Plan withdrawn"
  }
}

/** What approving did to the step, once it was approved. */
const carried = (fate: RunningFateDto, name: string): string => {
  switch (fate.fate) {
    case "continue":
      return `${name} kept going`
    case "interrupt":
      return `${name} was sent a message`
    case "stop":
      return `${name} was stopped and runs again`
  }
}

/** `name` is the step's, as its row names it; `status` is that row's. */
export const midStepFace = (
  plan: MidStepPlanDto,
  status: StepStatus | undefined,
  name: string,
): MidStepFace => {
  switch (plan.outcome) {
    case "waiting":
      return status === "running"
        ? { _tag: "Open" }
        : {
            _tag: "Line",
            line:
              status === "gate"
                ? `Plan waiting on ${name} · back to the orchestrator with its document when you approve`
                : `Plan waiting on ${name}`,
          }
    case "reworking":
      return {
        _tag: "Line",
        line: `Plan proposed · back with the orchestrator, with ${name}'s document`,
      }
    case "applied":
      return { _tag: "Line", line: `Plan approved · ${carried(plan.running, name)}` }
    case "withdrawn":
      return { _tag: "Line", line: withdrawn(plan.why, name) }
  }
}

/** What the running entry says, and in which tone. */
export interface RunningWords {
  readonly text: string
  readonly tone: Tone
  /** The fate was never carried out, so an interrupt's message reads struck through. */
  readonly spent: boolean
}

/** Before approval, while the step runs: what approving would do to it. */
const ahead = (fate: RunningFateDto, lost: string | undefined): RunningWords => {
  switch (fate.fate) {
    case "continue":
      return { text: "Running now · keeps going untouched", tone: "neutral", spent: false }
    case "interrupt":
      return {
        text: "Running now · reads this at its next tool call",
        tone: "working",
        spent: false,
      }
    case "stop":
      return {
        text:
          lost === undefined
            ? "Running now · stops and reruns · its work so far is lost"
            : `Running now · stops and reruns · ${lost} of work is lost`,
        tone: "bad",
        spent: false,
      }
  }
}

/** A fate the step finished before. */
const spentWords = (fate: RunningFateDto, name: string): string => {
  switch (fate.fate) {
    case "continue":
      return `${name} finished first · nothing to keep running`
    case "interrupt":
      return `${name} finished first · this message was not sent`
    case "stop":
      return `${name} finished first · nothing is stopped or rerun`
  }
}

/**
 * The running entry's line. `lost` is how long the step has worked, which a stop throws
 * away — `undefined` where nothing measured it.
 */
export const runningWords = (
  plan: MidStepPlanDto,
  status: StepStatus | undefined,
  name: string,
  lost: string | undefined,
): RunningWords => {
  if (plan.outcome === "applied")
    return { text: `Approved · ${carried(plan.running, name)}`, tone: "neutral", spent: false }
  if (plan.outcome === "waiting" && status === "running") return ahead(plan.running, lost)
  const finished =
    plan.outcome !== "withdrawn" || plan.why === "replaced" || plan.why === "reconsulted"
  return {
    text: finished ? spentWords(plan.running, name) : "Not carried out",
    tone: "neutral",
    spent: true,
  }
}
