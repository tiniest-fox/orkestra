/**
 * How many files one slice of a trak's diff touches — the count the drawer's Changes tab
 * and the list row's compare mark both draw, read off the uncommitted slice.
 *
 * **The files the cap dropped count too.** `omittedFiles` is the engine saying the list was
 * cut; a count of what came back would read as the whole of it.
 *
 * **`undefined` for none, never `0`.** Both surfaces draw nothing for a clean checkout, and
 * a zero beside a tab or a ring is a mark saying there is nothing to see.
 *
 * Kind `pure`.
 */

import type { ChangesDto } from "../api/types"

export const changedFiles = (changes: ChangesDto | undefined): number | undefined => {
  if (changes === undefined) return undefined
  const count = changes.files.length + (changes.omittedFiles ?? 0)
  return count === 0 ? undefined : count
}
