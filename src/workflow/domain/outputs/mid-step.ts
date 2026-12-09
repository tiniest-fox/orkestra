// What the composer's conversation decides while a step runs: a plan that waits at the
// plan gate beside the running step, carrying what happens to that step, and a hand-off
// a person opens or keeps.
//
// **The running step's fate is part of the plan being approved**, never a choice beside
// it: a person approves one thing, and a different fate is asked of the composer.

import { Schema } from "effect"
import type { Proposal } from "./proposal.js"
import type { TrakId } from "../trak.js"

/**
 * What approving a mid-step plan does to the step running now — written by the composer
 * through `propose_plan`, so `fate` is the agent's own word.
 *
 * - `continue` — the step keeps going untouched; the plan follows it.
 * - `interrupt` — the step is sent `message`, which it reads at its next tool call, and
 *   keeps going; the plan follows it.
 * - `stop` — the step's turn is killed, its work so far kept on the branch, and the
 *   step run again first on `instruction`; the plan follows the rerun.
 */
export const RunningFate = Schema.Union(
  Schema.Struct({ fate: Schema.Literal("continue") }),
  Schema.Struct({ fate: Schema.Literal("interrupt"), message: Schema.NonEmptyTrimmedString }),
  Schema.Struct({ fate: Schema.Literal("stop"), instruction: Schema.NonEmptyTrimmedString }),
)
export type RunningFate = Schema.Schema.Type<typeof RunningFate>

/**
 * Why a waiting plan was taken off the table without being approved. `replaced` is the
 * composer proposing again, or filing the plan that reworks it; `replanned` a person sending the plan back; `reconsulted` the
 * running step sending it back itself; `left` the trak moving past the running step some
 * other way — a stop, a skip, an archive, or its gate taken with the hold released — or a
 * plan being reworked whose rework was never filed.
 */
export const Withdrawal = Schema.Literal("replaced", "replanned", "reconsulted", "left")
export type Withdrawal = Schema.Schema.Type<typeof Withdrawal>

/**
 * Where a mid-step plan stands. `Reworking` is a plan whose step finished first and whose
 * document a person approved: the plan is back with the composer, which reworks it with the
 * document in hand, and it is `replaced` once the composer files the fresh plan.
 */
export type MidStepOutcome =
  | { readonly _tag: "Waiting" }
  | { readonly _tag: "Reworking" }
  | { readonly _tag: "Applied" }
  | { readonly _tag: "Withdrawn"; readonly why: Withdrawal }

/**
 * One plan the composer proposed while a step ran — every one, applied, waiting or
 * withdrawn, in log order. At most one is `Waiting`.
 *
 * `held` is whether filing it put the hold on the step, which only a plan the run mode did
 * not take at once does, and never where a person's own hold already stood: that hold is
 * the person's, and this plan's ending does not lift it.
 */
export interface MidStepPlan {
  readonly id: string
  readonly step: number
  readonly proposal: Proposal
  readonly running: RunningFate
  readonly outcome: MidStepOutcome
  readonly held: boolean
}

/** Where a hand-off the conversation proposed stands. */
export type HandOffOutcome =
  | { readonly _tag: "Proposed" }
  | { readonly _tag: "Opened"; readonly trak: TrakId }
  /** `told` turns on once a composer turn has read that it was kept. */
  | { readonly _tag: "Kept"; readonly told: boolean }

/**
 * Work the composer's conversation found belongs outside this trak — a description and
 * nothing else, as a plan's hand-off is. Opened only by a person's Open, whatever the run
 * mode: opening a trak spends money. Kept, it goes back to the composer as something to
 * fold into this trak.
 */
export interface HandOffProposal {
  readonly id: string
  readonly description: string
  readonly outcome: HandOffOutcome
}
