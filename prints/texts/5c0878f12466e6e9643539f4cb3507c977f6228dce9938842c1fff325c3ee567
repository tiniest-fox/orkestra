/**
 * The goal's Pull request tab, everything it reads and presses: what the forge says of the
 * goal branch's pull request, the Merge press with its method, and the box that writes to
 * the composer.
 *
 * **The merge spends nothing and takes no `running`**, for `useMergePullRequest`'s reasons:
 * a composer turn under way does not refuse it, and the engine ends that turn once the
 * merge is in. Its callback refuses while its own press is in flight and while GitHub's
 * verdict is not `Mergeable`.
 *
 * **The method is this page's alone.** A goal records none, since only this press reads one,
 * so the pick is state here and goes with the press.
 *
 * **The box spends**: it is a `Chat`, on a `useGoalAct` of its own, so its refusal draws
 * beside its own press and the files attached in the chat bar never ride along with it.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { goalPullRequest, mergeGoalPullRequest } from "../../api/goals"
import { RefusedError } from "../../api/http"
import type { GoalDto, PullRequestDto } from "../../api/types"
import { refusalSaid } from "../../format/refusal"
import { POLL_MS, queryKeys } from "../../queryCache"
import {
  pullRefusedWords,
  type PullMerging,
} from "../trak-detail/finished/merge/useMergePullRequest"
import type { MergeMethodPick } from "../trak-detail/finished/merge/useSetMergeMethod"
import {
  pullMergeOf,
  type Forge,
  type MergeMethod,
  type PullMerge,
} from "../trak-detail/pull-request/pullRequest"
import { useForgeAnswer } from "../trak-detail/pull-request/usePullRequest"
import { goalRefusedField, useGoalAct } from "./useGoalAct"

export interface GoalPull {
  readonly forge: Forge
  /** The open pull request the Merge press is drawn from — `pullMergeOf`. */
  readonly merge: PullMerge | undefined
  readonly merging: PullMerging
  readonly methodPick: MergeMethodPick
  /** The box: its sentence, and the send, whose `sent` runs once the engine has it. */
  readonly box: {
    readonly what: string
    readonly write: (value: string) => void
    readonly send: (body: string, sent: () => void) => void
    readonly isPending: boolean
    readonly said: string | undefined
  }
}

/** Injectable so the key and the gate are reachable without React or a network. */
export const goalPullQueryOptions = (
  id: string,
  enabled: boolean,
  queryFn: () => Promise<PullRequestDto> = () => goalPullRequest(id),
) => ({
  queryKey: queryKeys.goalPullRequest(id),
  queryFn,
  enabled,
  refetchInterval: POLL_MS,
})

/** Injectable so the invalidation is reachable without React or a network. */
export const mergeGoalPullMutationOptions = (
  id: string,
  cache: {
    readonly invalidateQueries: (filters: {
      readonly queryKey: readonly unknown[]
    }) => Promise<void>
  },
  mutationFn: (method: MergeMethod) => Promise<void> = (method) => mergeGoalPullRequest(id, method),
) => ({
  mutationFn,
  onSuccess: () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: queryKeys.goal(id) }),
      cache.invalidateQueries({ queryKey: queryKeys.goals }),
      cache.invalidateQueries({ queryKey: queryKeys.goalPullRequest(id) }),
    ]),
})

/** Why the last merge did not land. The shared sentences for two of these name a trak. */
const mergeSaid = (error: unknown): string | undefined => {
  if (error === undefined) return undefined
  if (!(error instanceof RefusedError)) return "Could not merge the pull request."
  if (error.refusal._tag === "AtRest") return "This goal has already come to rest."
  if (error.refusal._tag === "NotParked") return "The goal has no pull request to merge."
  return refusalSaid(error.refusal)
}

const refusedField = (error: unknown): Pick<PullMerging, "github"> => {
  const github = pullRefusedWords(error)
  return github === undefined ? goalRefusedField(error) : { github }
}

/**
 * Whether the forge is asked: while a pull request stands, and not once it was closed, where
 * the tab draws the ways on instead of the card.
 */
const asks = (goal: GoalDto | undefined): boolean =>
  goal?.pull !== undefined && !(goal.state._tag === "AtGate" && goal.state.gate === "closed")

/** `goal` is the page's own, `undefined` while it loads. */
export const useGoalPull = (id: string, goal: GoalDto | undefined): GoalPull => {
  const cache = useQueryClient()
  const [method, setMethod] = useState<MergeMethod | undefined>(undefined)
  const [what, setWhat] = useState("")
  const forge = useForgeAnswer(goalPullQueryOptions(id, asks(goal)), goal?.branch)
  const merge = pullMergeOf(forge, method)
  const mutation = useMutation(mergeGoalPullMutationOptions(id, cache))
  // `say` is the one press used of it, and a running turn never refuses that.
  const chat = useGoalAct(id, false)
  const error = mutation.error ?? undefined
  const disabled = mutation.isPending || merge?.verdict?._tag !== "Mergeable"
  return {
    forge,
    merge,
    merging: {
      merge: () => {
        if (disabled) return
        mutation.mutate(merge.method)
      },
      isPending: mutation.isPending,
      disabled,
      said: mergeSaid(error),
      ...refusedField(error),
    },
    methodPick: { pick: setMethod, picking: undefined, said: undefined },
    box: {
      what,
      write: setWhat,
      send: (body, sent) => {
        if (body.trim() === "") return
        chat.say(body.trim(), () => {
          setWhat("")
          sent()
        })
      },
      isPending: chat.isPending,
      said: chat.said,
    },
  }
}
