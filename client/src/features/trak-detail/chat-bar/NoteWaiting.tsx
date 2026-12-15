/**
 * The note a person left on this step, waiting at its gate behind Recompose.
 *
 * **A waiting gate never fires a note.** On every mode, a gate that stops for a person —
 * manual, a smart stop, a hold — leaves the note here instead, because the person is the one
 * deciding. Recompose opens the sheet with the note in it; nothing opens it by itself.
 * **Approve drops the note, and this says so before the press**, because the press does
 * not: Approve takes the step's work as it stands and the note is spent with nothing done.
 *
 * One band above the chat bar rather than on each press, because the gate's Recompose sits
 * on a document card at one gate and beside the bar at the rest, and the note has to be
 * read in the same place at both.
 */

import type { ReactNode } from "react"
import { Route, StickyNote } from "lucide-react"
import Button from "../../../components/Button"
import type { Recomposing } from "./useRecompose"

const NoteWaiting = ({
  recomposing,
}: {
  /** The gate's recompose, carrying the note waiting behind it. */
  readonly recomposing: Recomposing
}): ReactNode =>
  recomposing.note === undefined ? undefined : (
    <div
      role="note"
      aria-label={`Your note on ${recomposing.note.at}`}
      className="flex min-w-0 items-start gap-3 border-t border-border bg-surface px-4 py-2.5"
    >
      <StickyNote
        size={16}
        strokeWidth={2.5}
        aria-hidden
        className="mt-0.5 shrink-0 text-source-human"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 text-sm text-fg">“{recomposing.note.text}”</span>
        <span className="text-xs text-fg-muted">
          Your note on {recomposing.note.at} waits behind Recompose. Approve drops it.
        </span>
      </div>
      <Button
        size="sm"
        variant="quiet"
        icon={Route}
        disabled={recomposing.asking}
        onClick={recomposing.open}
      >
        Recompose
      </Button>
    </div>
  )

export default NoteWaiting
