/**
 * The presses a stopped trak's notice holds — restart, the skip a failed effect adds and
 * the recompose a failed turn adds — keyed to one trak, read from one place. An aggregator
 * in `useBreakOut`'s shape rather than a hook of its own: each of the three keeps its own
 * mutation, custody and refusal.
 */

import { type FailedRecomposing, useRecomposeFailed } from "./useRecomposeFailed"
import { type Resumption, useResume } from "./useResume"
import { type EffectSkipping, useSkipEffects } from "./useSkipEffects"

export interface FailureWays {
  readonly resumption: Resumption
  readonly skipping: EffectSkipping
  readonly recomposing: FailedRecomposing
}

/** `running` is the detail's `custody.holder !== undefined`, as each of the three takes it. */
export const useFailureWays = (id: string, running: boolean): FailureWays => ({
  resumption: useResume(id, running),
  skipping: useSkipEffects(id, running),
  recomposing: useRecomposeFailed(id, running),
})
