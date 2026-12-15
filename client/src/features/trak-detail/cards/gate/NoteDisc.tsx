/**
 * The mark on Recompose's corner that says a note waits behind it — `ModeBadge`'s 16px disc
 * and ring, with the note glyph in the person's colour.
 *
 * **Top left**, so it sits clear of the seam where Recompose welds to Approve. The press
 * keeps its own word, *Recompose*, and never *Recompose with note*: the disc is the whole of
 * what changes.
 *
 * `children` is the press; the wrapper is `relative` so the disc can stand off its corner.
 * With no `children` the disc stands inline, after a label — the phone menu's Recompose
 * item, where there is no press edge for it to sit on.
 */

import type { ReactNode } from "react"
import { StickyNote } from "lucide-react"

const Disc = ({ corner }: { readonly corner: boolean }): ReactNode => (
  <span
    aria-hidden
    className={`pointer-events-none z-10 flex size-4 shrink-0 items-center justify-center rounded-pill bg-surface ring-1 ring-border ${
      corner ? "absolute -top-1.5 -left-1.5" : "relative"
    }`}
  >
    <StickyNote size={10} strokeWidth={2.5} className="text-source-human" />
  </span>
)

const NoteDisc = ({ children }: { readonly children?: ReactNode }): ReactNode =>
  children === undefined ? (
    <Disc corner={false} />
  ) : (
    <span className="relative flex">
      {children}
      <Disc corner />
    </span>
  )

export default NoteDisc
