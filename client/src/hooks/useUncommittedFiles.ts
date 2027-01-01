/**
 * How many files a trak's checkout has changed and not committed, asked once per `stamp` —
 * the count the drawer's Changes tab and the list row's compare mark draw. Both read the
 * uncommitted slice of `GET /api/traks/:id/changes`, which is a `git diff` per ask — in its
 * `counts` form, every file and no lines, since a count is all either draws.
 *
 * **A stamp, not an interval.** The stamp is when the trak last moved (`checkoutStamp.ts`),
 * and a new stamp is a new key, so git is asked when the work moved and not on a clock — a
 * drawer left open on Map, or a list of a dozen working traks, asks nothing while nothing
 * happens. A stamp's answer is never re-asked; the commit at the end of a step sweeps it with
 * every other slice of the trak (`useEngineStream`).
 *
 * **The list and an open trak share one ask.** The same state of a trak is the same stamp on
 * both. The list hears of a move later than the drawer does, so a surface with an older stamp
 * takes the newest one asked for, whose read began after the moment the older one names.
 * Stamps that pass while a read runs share the one read after it — `trakUncommittedCounts`.
 *
 * **The count holds while a new stamp is asked.** Without a placeholder it would vanish for
 * the length of a `git diff` on every call an agent makes. The placeholder is the newest
 * answer held for the trak — any stamp's, or the Changes tab's own summary of the slice,
 * which lists every file as a count does — and never a file a card asked for on its own,
 * which sits under the same prefix holding one file.
 *
 * Kind `hook`.
 */

import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { trakUncommittedCounts } from "../api/changes"
import type { ChangesDto } from "../api/types"
import { changedFiles } from "../format/changedFiles"
import { queryKeys } from "../queryCache"

const newestHeld = (cache: QueryClient, id: string): ChangesDto | undefined => {
  let newest: { readonly data: ChangesDto; readonly at: number } | undefined
  for (const [key, data] of cache.getQueriesData<ChangesDto>({
    queryKey: queryKeys.changes(id, "uncommitted"),
  })) {
    if (key[3] === "file" || data === undefined) continue
    const at = cache.getQueryState(key)?.dataUpdatedAt ?? 0
    if (newest === undefined || at > newest.at) newest = { data, at }
  }
  return newest?.data
}

/** `stamp`, or the newest one asked for where that is later. */
const newestAsked = (cache: QueryClient, id: string, stamp: number): number =>
  cache
    .getQueriesData({ queryKey: queryKeys.uncommittedStamps(id) })
    .reduce((newest, [key]) => Math.max(newest, Number(key.at(-1))), stamp)

/**
 * The query for one trak at one stamp — `useQueries` takes it for the list's rows. With no
 * stamp, which is a trak whose detail has not loaded, it asks nothing.
 */
export const uncommittedOptions = (cache: QueryClient, id: string, stamp: number | undefined) => ({
  queryKey: queryKeys.uncommittedAt(id, newestAsked(cache, id, stamp ?? 0)),
  queryFn: () => trakUncommittedCounts(id),
  staleTime: Number.POSITIVE_INFINITY,
  placeholderData: () => newestHeld(cache, id),
  enabled: stamp !== undefined,
})

export const useUncommittedFiles = (id: string, stamp: number | undefined): number | undefined => {
  const cache = useQueryClient()
  return changedFiles(useQuery(uncommittedOptions(cache, id, stamp)).data)
}
