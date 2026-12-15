/**
 * The mark on Recompose's corner that says a note waits behind it — `ModeBadge`'s 16px disc
 * and ring, with the note glyph in the person's colour.
 *
 * **Top left**, so it sits clear of the seam where Recompose welds to Approve. The press
 * keeps its own word, *Recompose*, and never *Recompose with note*: the disc is the whole of
 * what changes.
 *
 * `children` is the press; the wrapper is `relative` so the disc can stand off its corner.
 */

import type { ReactNode } from "react"
import { StickyNote } from "lucide-react"

const NoteDisc = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <span className="relative flex">
    {children}
    <span
      aria-hidden
      className="pointer-events-none absolute -top-1.5 -left-1.5 z-10 flex size-4 items-center justify-center rounded-pill bg-surface ring-1 ring-border"
    >
      <StickyNote size={10} strokeWidth={2.5} className="text-source-human" />
    </span>
  </span>
)

export default NoteDisc
