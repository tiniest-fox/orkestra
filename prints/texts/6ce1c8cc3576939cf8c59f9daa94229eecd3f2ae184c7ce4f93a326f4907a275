/**
 * Send a failed agent or composer turn back to the composer instead of retrying it.
 * **Spends a composer turn**, and drops the failed step's uncommitted edits.
 *
 * **`useResume`'s contract, and one more piece of state.** Every rule that hook records
 * holds here unchanged — non-submittable while in flight, disabled while something drives
 * the trak, a callback that refuses when disabled, `onSuccess` returning the invalidation,
 * and nothing auto-firing: a failed trak is still failed on the next poll, so a recompose
 * in an effect would spend on every render. What this adds is the confirmation the press
 * opens and the note typed into it, both held here so they reset together when the trak
 * on screen changes — a confirmation left open across a step to another trak would be
 * asking about a failure that is no longer in front of anybody.
 *
 * Not `useRecompose`, which is `Replan` at a step gate or mid-turn under the name the chat
 * bar draws it by: that one commits the step's work first, and this one discards it.
 *
 * **Three refusals worth a sentence**: `NotRecomposable` where the failure moved under a
 * stale screen, `EditsKept` where git would not drop the edits, and `Driving` on a second
 * press. `format/refusal.ts` owns the wording.
 */

import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { recompose } from "../../../api/actions"
import { RefusedError } from "../../../api/http"
import { refusalSaid } from "../../../format/refusal"
import { queryKeys } from "../../../queryCache"
import { useScopedTo } from "../../../hooks/useScopedTo"

export interface FailedRecomposing {
  /** Whether the confirmation is open. */
  readonly asking: boolean
  readonly open: () => void
  readonly cancel: () => void
  readonly note: string
  readonly setNote: (note: string) => void
  /** Send it. Silently does nothing while disabled, whatever the control did. */
  readonly send: () => void
  readonly isPending: boolean
  readonly disabled: boolean
  /** Why the last press did not land, in a sentence. `undefined` when none has failed. */
  readonly said: string | undefined
}

/** Injectable so the decisions here are reachable without React or a network. */
export const recomposeFailedMutationOptions = (
  id: string,
  cache: {
    readonly invalidateQueries: (filters: {
      readonly queryKey: readonly unknown[]
    }) => Promise<void>
  },
  mutationFn: (note: string) => Promise<void> = (note) => recompose(id, note),
) => ({
  mutationFn,
  onSuccess: () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: queryKeys.trak(id) }),
      cache.invalidateQueries({ queryKey: queryKeys.traks }),
    ]),
})

/** `running` is the detail's `custody.holder !== undefined`, read by the caller as `useResume`'s is. */
export const useRecomposeFailed = (id: string, running: boolean): FailedRecomposing => {
  const cache = useQueryClient()
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState("")
  const options = recomposeFailedMutationOptions(id, cache)
  const mutation = useMutation({
    ...options,
    // The confirmation shuts and its note empties only once the press has landed, so a
    // refused one keeps what was typed beside the sentence saying why.
    onSuccess: async () => {
      await options.onSuccess()
      setAsking(false)
      setNote("")
    },
  })
  useScopedTo(id, () => {
    mutation.reset()
    setAsking(false)
    setNote("")
  })
  const disabled = mutation.isPending || running
  const error = mutation.error ?? undefined

  return {
    asking,
    open: () => {
      setAsking(true)
    },
    cancel: () => {
      setAsking(false)
    },
    note,
    setNote,
    send: () => {
      if (disabled) return
      mutation.mutate(note)
    },
    isPending: mutation.isPending,
    disabled,
    said:
      error === undefined
        ? undefined
        : error instanceof RefusedError
          ? refusalSaid(error.refusal)
          : "Could not send that to the composer.",
  }
}
