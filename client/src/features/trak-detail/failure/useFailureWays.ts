/**
 * The presses a stopped trak's notice holds — restart, the skip a failed effect adds, the
 * recompose a failed turn adds and the model switch a step whose CLI could not run adds — keyed to one trak, read from one place. An aggregator
 * in `useBreakOut`'s shape rather than a hook of its own: each of the four keeps its own
 * mutation, custody and refusal.
 */

import { type FailedRecomposing, useRecomposeFailed } from "./useRecomposeFailed"
import { type Resumption, useResume } from "./useResume"
import { type EffectSkipping, useSkipEffects } from "./useSkipEffects"
import { type ModelSwitching, useSwitchModel } from "./useSwitchModel"

export interface FailureWays {
  readonly resumption: Resumption
  readonly skipping: EffectSkipping
  readonly recomposing: FailedRecomposing
  readonly switching: ModelSwitching
}

/** `running` is the detail's `custody.holder !== undefined`, as each of the four takes it. */
export const useFailureWays = (id: string, running: boolean): FailureWays => ({
  resumption: useResume(id, running),
  skipping: useSkipEffects(id, running),
  recomposing: useRecomposeFailed(id, running),
  switching: useSwitchModel(id, running),
})
