/**
 * Approve on a plan the composer proposed beside the running step. **Spends money**: an
 * `interrupt` steers the running turn and a `stop` runs its step again.
 *
 * **The press names the plan it was drawn for.** A bare Approve while a step runs lands on
 * whatever the log holds when it arrives — the step's own gate, if the step finished first,
 * or a newer plan. With the id the engine refuses `409 ProposalMoved` instead, and the
 * sentence says to look again.
 *
 * **No `running` argument**, for `useHandOff`'s reason: the route applies the plan beside
 * the running step's drive rather than starting one, so a turn running is exactly when it
 * is pressed. The pending guard holds on both halves: disabled while in flight, and the
 * callback refuses while disabled.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { approveMidStep } from "../../../api/actions"
import { RefusedError } from "../../../api/http"
import { refusalSaid } from "../../../format/refusal"
import { queryKeys } from "../../../queryCache"
import { useScopedTo } from "../../../hooks/useScopedTo"

export interface MidStepApproval {
  /** Approve the plan with this id. Silently does nothing while disabled. */
  readonly approve: (plan: string) => void
  readonly isPending: boolean
  readonly disabled: boolean
  /** Why the last press did not land, in a sentence. `undefined` when none has failed. */
  readonly said: string | undefined
}

/** Injectable so the decisions here are reachable without React or a network. */
export const midStepMutationOptions = (
  id: string,
  cache: {
    readonly invalidateQueries: (filters: {
      readonly queryKey: readonly unknown[]
    }) => Promise<void>
  },
  mutationFn: (plan: string) => Promise<void> = (plan) => approveMidStep(id, plan),
) => ({
  mutationFn,
  // The list as well as this trak: a stop moves the row's activity.
  onSuccess: () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: queryKeys.trak(id) }),
      cache.invalidateQueries({ queryKey: queryKeys.traks }),
    ]),
})

export const useApproveMidStep = (id: string): MidStepApproval => {
  const cache = useQueryClient()
  const mutation = useMutation(midStepMutationOptions(id, cache))
  useScopedTo(id, mutation.reset)
  const disabled = mutation.isPending
  const error = mutation.error ?? undefined
  return {
    approve: (plan) => {
      if (disabled) return
      mutation.mutate(plan)
    },
    isPending: mutation.isPending,
    disabled,
    said:
      error === undefined
        ? undefined
        : error instanceof RefusedError
          ? refusalSaid(error.refusal)
          : "Could not send that.",
  }
}
