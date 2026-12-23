/**
 * How many files a trak's checkout has changed and not committed, asked once per `stamp` —
 * the count the drawer's Changes tab and the list row's compare mark draw. Both read the
 * uncommitted slice of `GET /api/traks/:id/changes`, which is a `git diff` per ask — in its
 * `counts` form, every file and no lines, since a count is all either draws.
 *
 * **A stamp, not an interval.** The caller stamps what of the trak moves when its agent does
 * something, and a new stamp is a new key, so git is asked when the work moved and not on a
 * clock — a drawer left open on Map, or a list of a dozen working traks, asks nothing while
 * nothing happens. A stamp's answer is never re-asked; the commit at the end of a step sweeps
 * it with every other slice of the trak (`useEngineStream`).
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
import { trakChanges } from "../api/changes"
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

/** The query for one trak at one stamp — `useQueries` takes it for the list's rows. */
export const uncommittedOptions = (cache: QueryClient, id: string, stamp: string) => ({
  queryKey: queryKeys.uncommittedAt(id, stamp),
  queryFn: () => trakChanges(id, "uncommitted", "counts"),
  staleTime: Number.POSITIVE_INFINITY,
  placeholderData: () => newestHeld(cache, id),
})

export const useUncommittedFiles = (id: string, stamp: string): number | undefined => {
  const cache = useQueryClient()
  return changedFiles(useQuery(uncommittedOptions(cache, id, stamp)).data)
}
