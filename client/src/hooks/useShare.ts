/**
 * The owner's press on a person's level, or their ×: one `ShareChanged` on a root trak's
 * log or one `GoalShareChanged` on a root goal's. **Spends nothing** and starts no drive,
 * so it takes no `running`, for `useSetMode`'s reason — the route appends one event and
 * nothing moves. The guard is its own pending flag, and a callback that refuses while it
 * is set.
 *
 * Every access answer is swept, because a share on a root changes the answer for every
 * trak and sub-goal under it; the lists and the item's detail too, which carry the faces
 * and `speakers`.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { shareGoal } from "../api/goals"
import { RefusedError } from "../api/http"
import { shareTrak } from "../api/trak"
import type { ShareRequestDto } from "../api/types"
import { refusalSaid } from "../format/refusal"
import { queryKeys } from "../queryCache"
import type { Shareable } from "./useAccess"
import { useScopedTo } from "./useScopedTo"

export interface Sharing {
  readonly share: (request: ShareRequestDto) => void
  readonly isPending: boolean
  /** Why the last share was refused, in the engine's words. */
  readonly said: string | undefined
}

/** Injectable so the invalidation is reachable without React or a network. */
export const shareMutationOptions = (
  item: Shareable,
  cache: {
    readonly invalidateQueries: (filters: {
      readonly queryKey: readonly unknown[]
    }) => Promise<void>
  },
  mutationFn: (request: ShareRequestDto) => Promise<void> = (request) =>
    "trak" in item ? shareTrak(item.trak, request) : shareGoal(item.goal, request),
) => ({
  mutationFn,
  onSuccess: () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: queryKeys.everyAccess }),
      cache.invalidateQueries({
        queryKey: "trak" in item ? queryKeys.trak(item.trak) : queryKeys.goal(item.goal),
      }),
      cache.invalidateQueries({ queryKey: "trak" in item ? queryKeys.traks : queryKeys.goals }),
    ]),
})

export const useShare = (item: Shareable): Sharing => {
  const cache = useQueryClient()
  const mutation = useMutation(shareMutationOptions(item, cache))
  useScopedTo("trak" in item ? `trak:${item.trak}` : `goal:${item.goal}`, mutation.reset)
  const error = mutation.error ?? undefined
  return {
    share: (request) => {
      if (mutation.isPending) return
      mutation.mutate(request)
    },
    isPending: mutation.isPending,
    said:
      error === undefined
        ? undefined
        : error instanceof RefusedError
          ? refusalSaid(error.refusal)
          : "Could not change who is in.",
  }
}
