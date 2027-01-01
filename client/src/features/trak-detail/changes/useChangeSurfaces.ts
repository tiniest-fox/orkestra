/**
 * The two places the page draws a trak's diff from, held together: the Changes tab, and
 * the change maps on the step's own documents — with the press that goes from one to the
 * other, and the count the tab wears.
 *
 * One hook because the press is the joint: Open in Changes picks the tab's slice, lands
 * it on a file and shows it, so the three are one value at the page rather than three it
 * has to wire to each other.
 */

import type { Level } from "../../../components/StepBar"
import type { TrakDetailDto } from "../../../api/types"
import { useUncommittedFiles } from "../../../hooks/useUncommittedFiles"
import type { MapRow } from "../family/rows"
import { changedFiles } from "../../../format/changedFiles"
import { detailStamp } from "../../../format/checkoutStamp"
import { UNCOMMITTED } from "./slices"
import { type Changes, useChanges } from "./useChanges"
import { type Landing, useLanding } from "./useLanding"
import { type StepSlice, useStepDiff } from "./useStepDiff"

export interface ChangeSurfaces {
  readonly tab: Changes
  /** The slice the position's own documents describe, once it is in. */
  readonly slice: StepSlice | undefined
  readonly landing: Landing
  /** Files the checkout has changed and not committed — the tab's count — or `undefined`
   *  for none. */
  readonly files: number | undefined
  /** A press on a surface tab. Changes opens on the uncommitted diff wherever the count is
   *  drawn; every other surface is shown as it was. */
  readonly move: (to: Level) => void
}

/**
 * Keyed to `at` like every press on the page, which at a spawn's piece is the piece, and
 * `owner` is that trak's detail; `row` is the position the rail stands on, and `level` the
 * altitude, which is what decides when git is asked — the tab while it shows, the step's
 * slice while the step shows a change map.
 */
export const useChangeSurfaces = (
  at: string,
  row: MapRow | undefined,
  owner: TrakDetailDto | undefined,
  level: Level,
  setLevel: (to: Level) => void,
): ChangeSurfaces => {
  const tab = useChanges(at, row, level === "changes")
  const slice = useStepDiff(at, row, owner?.log ?? [], level === "step")
  const landing = useLanding(tab.pick, () => {
    setLevel("changes")
  })
  // The tab's count, at every altitude, asked again when the owner's log or transcript moves
  // rather than on a clock, and not before its detail is in — `useUncommittedFiles`. While the tab itself is showing
  // Uncommitted it polls that slice, and the count reads its answer, so the two never
  // disagree on screen.
  const asked = useUncommittedFiles(at, owner === undefined ? undefined : detailStamp(owner))
  const files = tab.at === UNCOMMITTED && tab.data !== undefined ? changedFiles(tab.data) : asked
  // **A press on the tab goes straight to what its count counts.** Arriving from another
  // surface with uncommitted work, the tab opens on that diff rather than on All changes,
  // which would draw a different number of files than the tab just said. A press on the tab
  // already showing leaves the reader's pick alone, and a clean checkout opens as it did.
  const move = (to: Level): void => {
    if (to === "changes" && files !== undefined && level !== "changes") tab.pick(UNCOMMITTED)
    setLevel(to)
  }
  return { tab, slice, landing, files, move }
}
