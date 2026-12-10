/**
 * A folder's direct children as glyphs and numbers in a tinted pill, a zero half left out.
 * Hidden from a screen reader: the row's description says the same in words.
 */

import type { ReactNode } from "react"
import { File, Folder } from "lucide-react"
import type { FolderCounts } from "./treeCounts"

const FolderBadge = ({ counts }: { readonly counts: FolderCounts }): ReactNode => (
  <span
    aria-hidden
    className="ml-2 flex h-4 shrink-0 items-center gap-1 rounded-pill bg-surface-2 px-1.5 text-2xs text-fg-subtle tabular-nums"
  >
    {counts.folders > 0 && (
      <>
        <Folder size={9} className="shrink-0" />
        {counts.folders.toLocaleString("en-US")}
      </>
    )}
    {counts.folders > 0 && counts.files > 0 && <span className="w-0.5" />}
    {counts.files > 0 && (
      <>
        <File size={9} className="shrink-0" />
        {counts.files.toLocaleString("en-US")}
      </>
    )}
  </span>
)

export default FolderBadge
