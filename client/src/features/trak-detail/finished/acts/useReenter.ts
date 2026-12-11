/**
 * Send a trak at rest back to the Orchestrator, from the box at the foot of its finished
 * pane. **Spends money**: it is the bar's one word to the composer, which the engine turns
 * into a re-entry at rest — the composer answers it, or adds steps to the plan.
 *
 * **`send` takes the body rather than reading it back off the draft.** On the finished
 * pane's pull-request half a person ticks failing checks, review conversations and the
 * forge's refusal, and `reentryBody` composes those and the sentence into one string — so
 * the draft here is the sentence alone and the caller owns what is actually sent.
 *
 * **The draft lives here, and is held per trak**, for `useSendChat`'s reasons: clearing it
 * is the mutation's decision, and sending a finished trak back with another trak's words
 * re-opens it with somebody else's instructions.
 *
 * **Which states offer this is narrower than what the engine accepts**: every at-rest state
 * re-enters, and this surface offers the ones with an ending pane — `changesOffered`.
 */

import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { askComposer } from "../../../../api/actions"
import { RefusedError } from "../../../../api/http"
import { refusalSaid } from "../../../../format/refusal"
import { queryKeys } from "../../../../queryCache"
import { useScopedTo } from "../../../../hooks/useScopedTo"

/** One press, whole: the body it composed. */
export interface Reentry {
  readonly what: string
  /** The pull request's base branch where its refusal to merge was ticked — `pickedBase`. */
  readonly base: string | undefined
}

export interface Changes {
  /**
   * The sentence in the field, for the trak this hook is keyed to. Survives a refusal — that
   * is the whole reason it is here — and stays with that trak when a reader steps to another.
   *
   * **The sentence, not the body that is sent.** A finished pane with a pull request on it
   * composes several ticked things around this one, which is why `send` takes what to send
   * rather than reading it back off here.
   */
  readonly what: string
  readonly write: (value: string) => void
  /**
   * Send it back, with the body the caller composed — `reentryBody`, which is the sentence
   * above plus whatever was ticked — and the forge's base where its refusal was ticked.
   * Silently does nothing while disabled or where the body is blank.
   */
  readonly send: (body: string, base?: string) => void
  readonly isPending: boolean
  readonly disabled: boolean
  /** Why the last press did not land, in a sentence. `undefined` when none has failed. */
  readonly said: string | undefined
}

/** Injectable so the decisions here are reachable without React or a network. */
export const reenterMutationOptions = (
  id: string,
  cache: {
    readonly invalidateQueries: (filters: {
      readonly queryKey: readonly unknown[]
    }) => Promise<void>
  },
  mutationFn: (sent: Reentry) => Promise<void> = (sent) => askComposer(id, sent.what, sent.base),
) => ({
  mutationFn,
  // Both: re-entering takes the trak out of rest and starts the composer's turn, which moves the detail on this screen and the row in the list behind it.
  onSuccess: () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: queryKeys.trak(id) }),
      cache.invalidateQueries({ queryKey: queryKeys.traks }),
    ]),
})

/** `running` is the detail's `custody.holder !== undefined`, for `useApprove`'s reason. */
export const useReenter = (id: string, running: boolean): Changes => {
  const cache = useQueryClient()
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({})
  const what = drafts[id] ?? ""
  const options = reenterMutationOptions(id, cache)
  const mutation = useMutation({
    ...options,
    // The factory's own invalidation, awaited rather than repeated, and the field emptied
    // only once it has answered. `isPending` covers the gap either way — and `id` is the
    // trak the press was fired at, for the reason `useSendChat` records.
    onSuccess: async () => {
      await options.onSuccess()
      setDrafts((held) => ({ ...held, [id]: "" }))
    },
  })
  useScopedTo(id, mutation.reset)
  const disabled = mutation.isPending || running
  const error = mutation.error ?? undefined

  return {
    what,
    write: (value) => {
      setDrafts((held) => ({ ...held, [id]: value }))
    },
    send: (body, base) => {
      // Blank is refused here rather than by the engine: a turn spawned to read nothing
      // spends the same as one spawned to read a paragraph.
      if (disabled || body.trim() === "") return
      mutation.mutate({ what: body.trim(), base })
    },
    isPending: mutation.isPending,
    disabled,
    said:
      error === undefined
        ? undefined
        : error instanceof RefusedError
          ? refusalSaid(error.refusal)
          : "Could not send that back.",
  }
}
