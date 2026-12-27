/**
 * Answer a step's request to connect an MCP server: connected, or carry on without it.
 * **Spends money** — either resumes the step's session.
 *
 * Under `usePermit`'s contract, and for its reasons: non-submittable while in flight,
 * disabled while `custody.holder` is set, the callback refusing when disabled, `onSuccess`
 * returning the invalidation, nothing auto-firing, and the mutation scoped to the trak id.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { answerServer } from "../../api/actions"
import { RefusedError } from "../../api/http"
import { refusalSaid } from "../../format/refusal"
import { queryKeys } from "../../queryCache"
import { useScopedTo } from "../../hooks/useScopedTo"

/** The press that answers a server request, as the card's footer takes it. */
export interface AnsweringServer {
  /** Connected, or carry on without it. Silently does nothing while disabled. */
  readonly send: (connected: boolean) => void
  /**
   * The answer in flight — `true` connected, `false` carry on without it — or `undefined`
   * when none is. Which one, rather than whether, so the spinner sits on the press that sent
   * it: a Connect finishing would otherwise spin Carry on without it.
   */
  readonly pending: boolean | undefined
  /** Set while an answer is in flight, while something drives the trak or goal, and off a gate. */
  readonly disabled: boolean
  /** Why the last press did not land, in a sentence. `undefined` when none has failed. */
  readonly said: string | undefined
}

/**
 * `running` is the detail's `custody.holder !== undefined`, read by the caller, and `gate`
 * the drawn state's, as `useApprove` takes it.
 */
export const useAnswerServer = (
  id: string,
  gate: number | undefined,
  running: boolean,
): AnsweringServer => {
  const cache = useQueryClient()
  const mutation = useMutation({
    mutationFn: (press: { readonly gate: number; readonly connected: boolean }) =>
      answerServer(id, press.gate, press.connected),
    onSuccess: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: queryKeys.trak(id) }),
        cache.invalidateQueries({ queryKey: queryKeys.traks }),
      ]),
  })
  useScopedTo(id, mutation.reset)
  const disabled = mutation.isPending || running || gate === undefined
  const error = mutation.error ?? undefined
  return {
    send: (connected) => {
      if (disabled) return
      mutation.mutate({ gate, connected })
    },
    pending: mutation.isPending ? mutation.variables.connected : undefined,
    disabled,
    said:
      error === undefined
        ? undefined
        : error instanceof RefusedError
          ? refusalSaid(error.refusal)
          : "Could not send that.",
  }
}
