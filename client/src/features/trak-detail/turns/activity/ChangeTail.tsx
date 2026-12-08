/**
 * What a run or a call changed, at the right end of its row: `+N −M`, then the count of
 * files and a file glyph, the glyph last so that runs' counts line up as a column.
 *
 * **Counts only, never a path.** The sentence says what the agent did and the diff says
 * where; this says how much. A call draws the same tail smaller than its run, so the two
 * read as one figure at two scales.
 */

import type { ReactNode } from "react"
import { File } from "lucide-react"
import type { CallChangeDto } from "../../../../api/types"

const ChangeTail = ({
  change,
  small = false,
}: {
  readonly change: CallChangeDto | undefined
  /** A call's tail inside an opened run, rather than the run's own. */
  readonly small?: boolean
}): ReactNode =>
  change === undefined ? undefined : (
    <span
      aria-label={`${String(change.added)} lines added, ${String(change.removed)} removed, in ${String(change.files)} ${change.files === 1 ? "file" : "files"}`}
      className={`flex shrink-0 items-center ${small ? "ml-auto gap-1" : "gap-1.5"} font-mono tabular-nums text-2xs ${small ? "opacity-80" : ""}`}
    >
      <span className="text-tone-good">+{String(change.added)}</span>
      <span className="text-tone-bad">−{String(change.removed)}</span>
      <span className="flex items-center gap-0.5 text-fg-subtle">
        {String(change.files)}
        <File size={small ? 9 : 11} strokeWidth={2} aria-hidden />
      </span>
    </span>
  )

export default ChangeTail
