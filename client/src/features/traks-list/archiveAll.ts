/**
 * What *Archive all* on the *Merged* header archives, and what its confirmation says.
 *
 * **Every member of every group, pieces before their root.** A group under *Merged* is
 * one row, but each piece on its band is a trak with a checkout of its own, and
 * archiving the root first would leave a piece's archive to race whatever the root's
 * take-over does with it. A piece archived first is simply gone when the root's turn
 * comes.
 *
 * **A running member is left alone**, as `useArchive` disables its press: the route
 * claims custody, and a trak somebody's turn holds is not one to take away underneath it.
 */

import type { TrakSummaryDto } from "../../api/types"
import type { TrakRow } from "./tree"

export interface ArchiveAllMembers {
  /** Archived in this order, one request at a time. */
  readonly go: readonly TrakSummaryDto[]
  /** Held by a running turn, and so not sent. */
  readonly running: readonly TrakSummaryDto[]
}

export const archiveAllMembers = (rows: readonly TrakRow[]): ArchiveAllMembers => {
  const members = rows.flatMap((row) => [...row.band, row.trak])
  return {
    go: members.filter((trak) => !trak.running),
    running: members.filter((trak) => trak.running),
  }
}

/** `archiveScope`'s sentence, said of many: every one of them was merged. */
export const archiveAllScope = (count: number, running: number): string => {
  const scope =
    count === 1
      ? "The checkout goes, and so do the branch, its base ref and its copy on GitHub. The merge commit stays."
      : `Each of the ${String(count)} checkouts goes, and so do its branch, its base ref and its copy on GitHub. The merge commits stay.`
  return running === 0
    ? scope
    : `${scope} ${String(running)} running ${running === 1 ? "is" : "are"} left alone.`
}
