/**
 * One thing a position raised, under its row on the Compose thread: the real card while a
 * person owes it something, one line once it is settled, opening back to the card.
 *
 * **The cards are the step tab's own** — `StepOutputView` and `ComposerOutputView` — so a
 * document, a question or a plan reads the same on either tab and the presses on an owed
 * one are the same presses. The page hands those in only for the trak it is of, and this
 * draws them only on the one thing owed, which is the newest thing at the row standing at
 * its gate.
 */

import { useState, type ReactNode } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"
import type { AgentDto } from "../../../api/types"
import type { PlanGate } from "../cards/plan/ProposalCard"
import type { HandOffBase } from "../cards/plan/handOff"
import ComposerOutputView from "../turns/output/ComposerOutputView"
import StepOutputView from "../turns/output/StepOutputView"
import type { Answering } from "../useAnswer"
import { type Raised, raisedLine } from "./thread"

/** The presses on whatever is owed, as the page builds them for the step tab. */
export interface ComposeGate {
  readonly actions: ReactNode
  readonly answering: Answering | undefined
  readonly planning: PlanGate | undefined
}

const RaisedCard = ({
  raised,
  gate,
  agents,
  handOffBase,
}: {
  readonly raised: Raised
  readonly gate: ComposeGate | undefined
  readonly agents: readonly AgentDto[]
  readonly handOffBase: HandOffBase | undefined
}): ReactNode =>
  raised._tag === "Step" ? (
    <StepOutputView
      output={raised.filed.output}
      head={
        raised.filed.of > 1
          ? `Attempt ${String(raised.filed.nth)} of ${String(raised.filed.of)}`
          : "Filed"
      }
      actions={gate?.actions}
      answering={gate?.answering}
      answered={raised.filed.answered}
      permitted={raised.filed.permitted}
      atGate={undefined}
      approved={undefined}
      cancelling={undefined}
    />
  ) : (
    <ComposerOutputView
      output={raised.output}
      actions={gate?.actions}
      answering={gate?.answering}
      answered={raised.answered}
      planning={gate?.planning}
      atGate={undefined}
      agents={agents}
      handOffBase={handOffBase}
      opened={undefined}
      goalOpened={undefined}
    />
  )

const RaisedView = ({
  raised,
  gate,
  agents,
  handOffBase,
}: {
  readonly raised: Raised
  /** The presses, where this is the thing owed — `undefined` on everything settled. */
  readonly gate: ComposeGate | undefined
  readonly agents: readonly AgentDto[]
  readonly handOffBase: HandOffBase | undefined
}): ReactNode => {
  const [open, setOpen] = useState(false)
  const card = <RaisedCard raised={raised} gate={gate} agents={agents} handOffBase={handOffBase} />
  if (raised.owed) return <li className="min-w-0 pl-8">{card}</li>
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <li className="flex min-w-0 flex-col gap-2 pl-8">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
        }}
        className="flex min-w-0 items-center gap-1.5 rounded-control px-1 py-0.5 text-left text-sm text-fg-muted hover:bg-hover-row"
      >
        <Chevron size={12} aria-hidden className="shrink-0 text-fg-subtle" />
        <span className="min-w-0 truncate">{raisedLine(raised)}</span>
      </button>
      {open && card}
    </li>
  )
}

export default RaisedView
