/**
 * One position's details, beside its mark in the desk rail while the pointer is over the
 * mark or keyboard focus is on it: what runs the position, how it is going, and the few
 * words the composer wrote for what it is for.
 *
 * **`fixed`, at a point `TrakRail` measured off the mark, and drawn beside the strip rather
 * than in it.** The strip is a 48px scroll box whose `mask-image` clips everything inside
 * it, `fixed` boxes included; `Rail` carries the rule. It has no rank of its own: `TrakRail`
 * ranks the rail it hangs off, so it clears the pane's pinned headers.
 *
 * **It looks like a menu's panel** — the surface, the edge and `shadow-menu` — because it is
 * the same thing: a panel hanging off the control that opened it. It takes no pointer, so it
 * never sits between the pointer and the mark below it.
 *
 * **Pinned, it holds the position's note for the composer** — `children`, the `NoteField` a
 * press on a mark that takes a note opens. Then it is a dialog rather than a tooltip: it
 * takes the pointer, it is wide enough for the field, and it hangs from the mark's top
 * rather than centering on it, so a field growing as it is typed into grows downward.
 */

import type { KeyboardEvent, ReactNode } from "react"
import { toneInk } from "../../../../format/tone"
import { statusText } from "../planView"
import type { MapRow } from "../rows"
import { shortTitle } from "../rows"

const RailCard = ({
  row,
  left,
  top,
  children,
  onClose,
}: {
  readonly row: MapRow
  /** The viewport point the card's left edge starts at, beside the mark. */
  readonly left: number
  /** The viewport point the card is centered on, the mark's own center. */
  readonly top: number
  /** What a pinned card holds under the position's head — its note field. */
  readonly children?: ReactNode
  /** Escape inside a pinned card shuts it. */
  readonly onClose?: () => void
}): ReactNode => (
  <div
    role={children === undefined ? "tooltip" : "dialog"}
    aria-label={children === undefined ? undefined : `Note for the composer on ${row.title}`}
    className={`fixed flex flex-col rounded-surface border border-border bg-surface px-3 py-2 shadow-menu ${
      children === undefined
        ? "pointer-events-none max-w-72 -translate-y-1/2 gap-0.5"
        : "w-80 -translate-y-4 gap-3 py-3"
    }`}
    style={{ left, top }}
    onKeyDown={(event: KeyboardEvent) => {
      if (event.key === "Escape") onClose?.()
    }}
  >
    <span className="flex min-w-0 items-baseline gap-2 text-sm">
      <span className="truncate font-medium text-fg">{row.title}</span>
      {/* No status word on a row with none — the ending's, whose title already says it. */}
      {row.status !== undefined && (
        <span className={`shrink-0 text-xs ${toneInk[row.tone]}`}>{statusText(row.status)}</span>
      )}
    </span>
    <span className="text-sm text-fg-muted">{shortTitle(row)}</span>
    {children === undefined ? undefined : (
      <>
        <span aria-hidden className="-mx-3 h-px bg-border" />
        {children}
      </>
    )}
  </div>
)

export default RailCard
