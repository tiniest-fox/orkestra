/**
 * Work the composer's conversation proposed for a new trak, under the step it was said
 * beside. Proposed, it is a card with two presses: Open, which opens the trak whatever the
 * run mode — the only way one opens, since it spends — and Keep in this trak, which hands
 * the idea back to the composer. Decided, it folds to what became of it.
 */

import type { ReactNode } from "react"
import { GitBranchPlus, SquareArrowOutUpRight } from "lucide-react"
import type { HandOffProposalDto } from "../../../api/types"
import Button from "../../../components/Button"
import CardShell from "../cards/CardShell"
import HandOffs from "../cards/plan/HandOffs"
import type { HandOffBase } from "../cards/plan/handOff"
import Folded from "./Folded"
import type { HandingOff } from "./useHandOff"

const HandOffView = ({
  handOff,
  base,
  deciding,
}: {
  readonly handOff: HandOffProposalDto
  readonly base: HandOffBase
  /** Open and Keep, for a viewer who may press them; absent for one who may not. */
  readonly deciding: HandingOff | undefined
}): ReactNode => {
  const opened = handOff.trak === undefined ? undefined : [handOff.trak]
  const card = (
    <CardShell
      icon={GitBranchPlus}
      head="Proposed for a new trak"
      actions={
        handOff.outcome !== "proposed" || deciding === undefined ? undefined : (
          <>
            <Button
              size="sm"
              variant="quiet"
              disabled={deciding.disabled}
              onClick={() => {
                deciding.keep(handOff.id)
              }}
            >
              Keep in this trak
            </Button>
            <Button
              size="sm"
              icon={SquareArrowOutUpRight}
              busy={deciding.isPending}
              disabled={deciding.disabled}
              onClick={() => {
                deciding.open(handOff.id)
              }}
            >
              Open
            </Button>
          </>
        )
      }
    >
      <HandOffs texts={[handOff.description]} base={base} opened={opened} />
      {deciding?.said === undefined || handOff.outcome !== "proposed" ? undefined : (
        <p role="alert" className="min-w-0 whitespace-pre-wrap break-words text-sm text-tone-bad">
          {deciding.said}
        </p>
      )}
    </CardShell>
  )
  switch (handOff.outcome) {
    case "proposed":
      return <li className="min-w-0 pl-8">{card}</li>
    case "opened":
      return <Folded line="Opened as a new trak">{card}</Folded>
    case "kept":
      return <Folded line="Kept in this trak · handed back to the orchestrator">{card}</Folded>
  }
}

export default HandOffView
