/**
 * The note a person left on this step, waiting at its gate — a band in the document card,
 * under the header, `HeldBand`'s sibling in the person's colour.
 *
 * **A gate that waits for a person never fires a note**, on any mode: the note waits here
 * behind Recompose instead, and the press is the person's. So the band quotes the note and
 * says what each press does with it — Recompose runs with it, Approve drops it.
 *
 * **In the card at both gates**, the one with its presses on the header and the one whose
 * presses moved beside the bar after a prose reply. Beside the bar Approve is a glyph whose
 * label cannot say it drops the note, so there this band is the only thing on screen that
 * does.
 *
 * Two lines of the note at most: the whole of it is in the sheet Recompose opens.
 */

import type { ReactNode } from "react"
import { StickyNote } from "lucide-react"
import type { GateNote } from "../../useNote"

const NoteBand = ({ note }: { readonly note: GateNote }): ReactNode => (
  <div
    role="note"
    aria-label={`Your note on ${note.at}`}
    className="flex min-w-0 items-start gap-2 border-b border-border p-2.5"
    // An alpha rather than an opaque mix, for `HeldBand`'s reason.
    style={{ background: "color-mix(in oklab, var(--color-source-human) 7%, transparent)" }}
  >
    <StickyNote
      size={12}
      strokeWidth={2.5}
      aria-hidden
      className="shrink-0 translate-y-0.5 text-source-human"
    />
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="line-clamp-2 text-sm text-fg">
        <span className="font-mono text-2xs uppercase tracking-wider text-fg-subtle">
          your note on {note.at} ·{" "}
        </span>
        “{note.text}”
      </span>
      <span className="text-xs text-fg-muted">Recompose runs with it. Approve drops it.</span>
    </span>
  </div>
)

export default NoteBand
