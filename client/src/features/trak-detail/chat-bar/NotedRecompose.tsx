/**
 * Recompose beside the bar at a step gate with nothing filed, while a note the person left on
 * the step waits behind it — the desk's half of *Behind the Disc*.
 *
 * **No words of the note at rest.** The press is filled, the expected press with a note
 * waiting, and wears `NoteDisc` at its top-left; that disc is the whole of the note on
 * screen. The note's words are one step away: hovering the press, or focusing it from the
 * keyboard, opens a card above it that quotes the note whole and says Recompose runs with
 * it. A press still goes straight to the sheet, which opens with the note as its draft —
 * the card is something to read, never a step on the way to recomposing.
 *
 * **Nothing here says what File it does to the note**, and that is the design rather than a
 * gap: no press drawn at this gate drops it.
 *
 * Drawn outside `BreakOut`'s `Reveal`, which clips what it holds: the disc stands off the
 * press's corner and the card hangs above it, and both would be cut away inside it.
 */

import type { ReactNode } from "react"
import { useState } from "react"
import { Route, StickyNote } from "lucide-react"
import Button from "../../../components/Button"
import type { GateNote } from "../useNote"
import NoteDisc from "../cards/gate/NoteDisc"
import type { Recomposing } from "./useRecompose"

/** The note whole, above the press. */
const NoteCard = ({ note }: { readonly note: GateNote }): ReactNode => (
  <span
    role="tooltip"
    className="absolute right-0 bottom-full z-30 mb-2 flex w-80 flex-col gap-1.5 rounded-surface border border-border bg-surface p-3 shadow-menu"
  >
    <span className="flex items-center gap-1.5 font-mono text-2xs uppercase tracking-wider text-source-human">
      <StickyNote size={11} strokeWidth={2.5} aria-hidden className="shrink-0" />
      your note on {note.at}
    </span>
    <span className="text-sm text-fg">“{note.text}”</span>
    <span className="text-xs text-fg-muted">Recompose runs with it.</span>
  </span>
)

const NotedRecompose = ({
  recomposing,
  note,
}: {
  readonly recomposing: Recomposing
  /** The note waiting behind the press — `recomposing.note`, narrowed by the caller. */
  readonly note: GateNote
}): ReactNode => {
  const [peeking, setPeeking] = useState(false)
  const [peek, unpeek] = [() => setPeeking(true), () => setPeeking(false)]
  return (
    <span
      className="relative ml-1 flex"
      onMouseEnter={peek}
      onMouseLeave={unpeek}
      onFocus={peek}
      onBlur={unpeek}
    >
      <NoteDisc>
        <Button
          variant="primary"
          size="lg"
          icon={Route}
          aria-label="Recompose — your note waits"
          // Live while something else drives, as the plain press is: it opens a field, and
          // the send inside the sheet is what the custody guard is on.
          disabled={recomposing.asking}
          onClick={() => {
            unpeek()
            recomposing.open()
          }}
        />
      </NoteDisc>
      {peeking && !recomposing.asking && <NoteCard note={note} />}
    </span>
  )
}

export default NotedRecompose
