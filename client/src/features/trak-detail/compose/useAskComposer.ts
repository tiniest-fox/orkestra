/**
 * Say something to the trak's composer — the Compose bar. **Spends money**: the composer
 * reads it in a conversation turn of its own.
 *
 * `useSendChat`'s contract, with its one difference kept and one more: **custody does not
 * disable it at all.** The engine takes a word to the composer whatever the trak is doing
 * short of rest, beside the drive rather than as one, so the page hands in `blocked` —
 * the trak at rest, or a viewer who may not chat — and nothing about who holds the trak.
 *
 * **The draft is held per trak**, for `useSendChat`'s reason: the page keys this to the
 * trak owning the position on screen, and the bar never unmounts. It is emptied only once
 * the engine has taken the message, so a refused paragraph stays in the field.
 */

import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { askComposer } from "../../../api/actions"
import { RefusedError } from "../../../api/http"
import { refusalSaid } from "../../../format/refusal"
import { queryKeys } from "../../../queryCache"
import { useScopedTo } from "../../../hooks/useScopedTo"

export interface Asking {
  readonly draft: string
  readonly write: (value: string) => void
  /** Send the draft. Silently does nothing while disabled or blank. */
  readonly send: () => void
  readonly isPending: boolean
  readonly disabled: boolean
  /** Why the last send did not land, in a sentence. `undefined` when none has failed. */
  readonly said: string | undefined
}

/** Injectable so the decisions here are reachable without React or a network. */
export const askComposerMutationOptions = (
  id: string,
  cache: {
    readonly invalidateQueries: (filters: {
      readonly queryKey: readonly unknown[]
    }) => Promise<void>
  },
  mutationFn: (message: string) => Promise<void> = (message) => askComposer(id, message),
) => ({
  mutationFn,
  onSuccess: () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: queryKeys.trak(id) }),
      cache.invalidateQueries({ queryKey: queryKeys.traks }),
    ]),
})

export const useAskComposer = (id: string, blocked: boolean): Asking => {
  const cache = useQueryClient()
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({})
  const draft = drafts[id] ?? ""
  const options = askComposerMutationOptions(id, cache)
  const mutation = useMutation({
    ...options,
    // `id` is the trak the press was fired at, so a slow send empties its own field.
    onSuccess: async () => {
      await options.onSuccess()
      setDrafts((held) => ({ ...held, [id]: "" }))
    },
  })
  useScopedTo(id, mutation.reset)
  const disabled = mutation.isPending || blocked
  const error = mutation.error ?? undefined
  return {
    draft,
    write: (value) => {
      setDrafts((held) => ({ ...held, [id]: value }))
    },
    send: () => {
      if (disabled || draft.trim() === "") return
      mutation.mutate(draft.trim())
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
