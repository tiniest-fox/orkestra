/**
 * Approve and Recompose welded, at a gate where a note the person left waits behind
 * Recompose — on the document card's header, and beside the bar once a prose reply has
 * taken the presses off the card.
 *
 * **Recompose leads while a note waits**, first in the weld and the filled press: the note
 * is a decision the person already made, so taking it is the expected press and Approve is
 * the one that asks to be meant. Recompose keeps its own word and wears `NoteDisc` on its
 * corner. Approve is the quiet half, and on the card its label is *Approve, drop note* —
 * the warning is on the press that drops it. Beside the bar both are glyphs at every width,
 * and the note's band in the document card is what says Approve drops it.
 *
 * Same weld as `GatePresses` and `BreakOut` draw by hand, aimed one level down here
 * because the disc's wrapper sits between the weld and the button it flattens.
 */

import type { ReactNode } from "react"
import { Check, Route } from "lucide-react"
import Button from "../../../../components/Button"
import type { Approval } from "../../useApprove"
import type { Recomposing } from "../../chat-bar/useRecompose"
import NoteDisc from "./NoteDisc"

const NotedWeld = ({
  approval,
  recomposing,
  size,
  words,
}: {
  readonly approval: Approval
  readonly recomposing: Recomposing
  /** `sm` on the card's header, `lg` beside the bar. */
  readonly size: "sm" | "lg"
  /** Whether the presses carry their words — on the card — or are glyphs, beside the bar. */
  readonly words: boolean
}): ReactNode => (
  <span className="flex shrink-0">
    <span className="flex [&_button]:rounded-r-none">
      <NoteDisc>
        <Button
          size={size}
          variant="primary"
          icon={Route}
          aria-label="Recompose — your note waits"
          disabled={recomposing.asking}
          onClick={recomposing.open}
        >
          {words ? "Recompose" : undefined}
        </Button>
      </NoteDisc>
    </span>
    <span className="flex [&>button]:rounded-l-none [&>button]:border-l-0">
      {/* `busy` makes it non-submittable while the drive is starting; `disabled` covers
          somebody else already driving. */}
      <Button
        size={size}
        variant="quiet"
        icon={Check}
        aria-label="Approve, drop note"
        busy={approval.isPending}
        disabled={approval.disabled}
        onClick={approval.approve}
      >
        {words ? "Approve, drop note" : undefined}
      </Button>
    </span>
  </span>
)

export default NotedWeld
