/**
 * Whether this page has drawn the screen it was opened at, which a frame tells its host's
 * page so that the page can lift the waiting screen it draws over it — `api/frame.ts`.
 *
 * A screen is drawn once its first read has settled, as rows or as the words for a failure:
 * a trak's or a goal's own read on its screen, the list's and the goals' on the list. The
 * login counts, because it is what there is to see. **Once true it stays true**, since what
 * loads after a move inside the frame is the frame's own to draw.
 *
 * **On a page drawn before its engine answers, a handed list counts as drawn**: the list, and a
 * trak it names, have something to show with no read settled — `useEarlyPage`.
 *
 * **It reads the cache and asks for nothing**: an observer here would be a second reader
 * with its own idea of when to ask. Cache events are passed on through `notifyManager`, in
 * the batch the screen's own queries redraw in, so this is never true a render early.
 */

import { useCallback, useState, useSyncExternalStore } from "react"
import { notifyManager, useQueryClient } from "@tanstack/react-query"
import type { QueryClient, QueryKey } from "@tanstack/react-query"
import { useRouterState } from "@tanstack/react-router"
import { queryKeys } from "../queryCache"
import { useEarlyPage } from "./useEarlyPage"

const settled = (client: QueryClient, key: QueryKey): boolean => {
  const status = client.getQueryState(key)?.status
  return status === "success" || status === "error"
}

/** The goals sit over the list, so it waits for them — but not through a failure's retries. */
const goalsSettled = (client: QueryClient): boolean =>
  settled(client, queryKeys.goals) ||
  (client.getQueryState(queryKeys.goals)?.fetchFailureCount ?? 0) > 0

const isDrawn = (
  client: QueryClient,
  list: boolean,
  trak: string | undefined,
  goal: string | undefined,
): boolean => {
  if (!settled(client, queryKeys.session)) return false
  if (client.getQueryData<boolean>(queryKeys.session) === false) return true
  if (trak !== undefined) return settled(client, queryKeys.trak(trak))
  if (goal !== undefined) return settled(client, queryKeys.goal(goal))
  return !list || (settled(client, queryKeys.traks) && goalsSettled(client))
}

export const useScreenDrawn = (
  /** The trak open on this page, or `undefined`. */
  trak: string | undefined,
  /** The goal open on it, or `undefined`. */
  goal: string | undefined,
): boolean => {
  const client = useQueryClient()
  const list = useRouterState({ select: (s) => s.location.pathname === "/" })
  const subscribe = useCallback(
    (onChange: () => void) => client.getQueryCache().subscribe(notifyManager.batchCalls(onChange)),
    [client],
  )
  const handed = useEarlyPage()?.handed.list
  const early = handed !== undefined && (list || handed.traks.some(({ id }) => id === trak))
  const now = useSyncExternalStore(subscribe, () => early || isDrawn(client, list, trak, goal))
  const [drawn, setDrawn] = useState(now)
  if (now && !drawn) setDrawn(true)
  return drawn || now
}
