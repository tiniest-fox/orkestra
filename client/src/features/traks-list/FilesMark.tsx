/**
 * How many files the step standing in this row has changed and not yet committed: the
 * compare glyph the drawer's Changes tab wears, then the count — beside the context ring.
 *
 * Quiet ink, like the ring's track: it is a reading of the work, not a status, so it takes
 * no tone. The glyph is the tab's own, so the row and the drawer name the diff with one mark.
 */

import type { ReactNode } from "react"
import { GitCompare } from "lucide-react"

const FilesMark = ({ count }: { readonly count: number }): ReactNode => {
  const says = `${String(count)} ${count === 1 ? "file" : "files"} changed and not committed`
  return (
    <span
      role="img"
      aria-label={says}
      title={says}
      className="flex shrink-0 items-center gap-1 text-fg-muted"
    >
      <GitCompare size={12} aria-hidden />
      <span className="font-mono text-2xs tabular-nums">{count}</span>
    </span>
  )
}

export default FilesMark
