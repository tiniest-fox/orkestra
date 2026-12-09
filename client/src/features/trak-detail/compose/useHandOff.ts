/**
 * Open or Keep on a hand-off the composer proposed. **Both spend money**: Open starts a
 * new trak's composer, Keep a conversation turn on this one.
 *
 * **No `running` argument**, for `useProcessPress`'s reason: neither route claims custody
 * or starts a drive on this trak, so nothing running refuses it, and a hand-off is
 * proposed exactly while a step runs. The two pending-guard halves hold: one mutation
 * covers both presses on every hand-off row, disabled while either is in flight, and the
 * callback refuses while disabled. Whether a hand-off is still open is the engine's
 * answer, `HandOffProposalDto.outcome`, and a press it has already decided is refused
 * `409 NoHandOff`.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { keepHandOff, openHandOff } from "../../../api/actions"
import { RefusedError } from "../../../api/http"
import { refusalSaid } from "../../../format/refusal"
import { queryKeys } from "../../../queryCache"
import { useScopedTo } from "../../../hooks/useScopedTo"

export interface HandingOff {
  readonly open: (handOff: string) => void
  readonly keep: (handOff: string) => void
  readonly isPending: boolean
  readonly disabled: boolean
  /** Why the last press did not land, in a sentence. `undefined` when none has failed. */
  readonly said: string | undefined
}

interface Decision {
  readonly handOff: string
  readonly open: boolean
}

/** Injectable so the decisions here are reachable without React or a network. */
export const handOffMutationOptions = (
  id: string,
  cache: {
    readonly invalidateQueries: (filters: {
      readonly queryKey: readonly unknown[]
    }) => Promise<void>
  },
  mutationFn: (decision: Decision) => Promise<void> = async ({ handOff, open }) => {
    if (open) await openHandOff(id, handOff)
    else await keepHandOff(id, handOff)
  },
) => ({
  mutationFn,
  // The list as well as this trak: an Open adds a row to it.
  onSuccess: () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: queryKeys.trak(id) }),
      cache.invalidateQueries({ queryKey: queryKeys.traks }),
    ]),
})

export const useHandOff = (id: string): HandingOff => {
  const cache = useQueryClient()
  const mutation = useMutation(handOffMutationOptions(id, cache))
  useScopedTo(id, mutation.reset)
  const disabled = mutation.isPending
  const error = mutation.error ?? undefined
  const decide = (handOff: string, open: boolean): void => {
    if (disabled) return
    mutation.mutate({ handOff, open })
  }
  return {
    open: (handOff) => {
      decide(handOff, true)
    },
    keep: (handOff) => {
      decide(handOff, false)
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
