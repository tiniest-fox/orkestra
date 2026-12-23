/**
 * Start a failed step over on another model, where its CLI could not run. **Spends an
 * agent turn**, and drops the failed turn's uncommitted edits.
 *
 * **`useRecomposeFailed`'s contract, with a pick in place of a note.** Non-submittable
 * while in flight, disabled while something drives the trak, a callback that refuses when
 * disabled, `onSuccess` returning the invalidation, and nothing auto-firing: a failed trak
 * is still failed on the next poll, so a switch in an effect would spend on every render.
 * The picker's open state and the pick are held here so they reset together when the trak
 * on screen changes.
 *
 * **The pick is `undefined` until a person makes one**, and the picker then draws its own
 * default. The hook holds no list of models, so it cannot know which one that is.
 *
 * **Four refusals worth a sentence**: `NotSwitchable` where the failure moved under a stale
 * screen, `ModelRefused` for the model, `EditsKept` where git would not drop the edits, and
 * `Driving` on a second press. `format/refusal.ts` owns the wording.
 */

import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { switchModel } from "../../../api/actions"
import { RefusedError } from "../../../api/http"
import { refusalSaid } from "../../../format/refusal"
import { queryKeys } from "../../../queryCache"
import { useScopedTo } from "../../../hooks/useScopedTo"

export interface ModelSwitching {
  /** Whether the picker is open. */
  readonly asking: boolean
  readonly open: () => void
  readonly cancel: () => void
  /** The model a person picked, or `undefined` before they pick one. */
  readonly picked: string | undefined
  readonly pick: (model: string) => void
  /** Send it. Silently does nothing while disabled, whatever the control did. */
  readonly send: (model: string) => void
  readonly isPending: boolean
  readonly disabled: boolean
  /** Why the last press did not land, in a sentence. `undefined` when none has failed. */
  readonly said: string | undefined
}

/** Injectable so the decisions here are reachable without React or a network. */
export const switchModelMutationOptions = (
  id: string,
  cache: {
    readonly invalidateQueries: (filters: {
      readonly queryKey: readonly unknown[]
    }) => Promise<void>
  },
  mutationFn: (model: string) => Promise<void> = (model) => switchModel(id, model),
) => ({
  mutationFn,
  onSuccess: () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: queryKeys.trak(id) }),
      cache.invalidateQueries({ queryKey: queryKeys.traks }),
    ]),
})

/** `running` is the detail's `custody.holder !== undefined`, read by the caller as `useResume`'s is. */
export const useSwitchModel = (id: string, running: boolean): ModelSwitching => {
  const cache = useQueryClient()
  const [asking, setAsking] = useState(false)
  const [picked, setPicked] = useState<string | undefined>(undefined)
  const options = switchModelMutationOptions(id, cache)
  const mutation = useMutation({
    ...options,
    // The picker shuts only once the press has landed, so a refused one keeps the pick
    // beside the sentence saying why.
    onSuccess: async () => {
      await options.onSuccess()
      setAsking(false)
      setPicked(undefined)
    },
  })
  useScopedTo(id, () => {
    mutation.reset()
    setAsking(false)
    setPicked(undefined)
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
    picked,
    pick: setPicked,
    send: (model) => {
      if (disabled) return
      mutation.mutate(model)
    },
    isPending: mutation.isPending,
    disabled,
    said:
      error === undefined
        ? undefined
        : error instanceof RefusedError
          ? refusalSaid(error.refusal)
          : "Could not switch the model.",
  }
}
