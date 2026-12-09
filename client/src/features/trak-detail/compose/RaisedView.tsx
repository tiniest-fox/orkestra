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

import type { ReactNode } from "react"
import type { AgentDto } from "../../../api/types"
import type { PlanGate } from "../cards/plan/ProposalCard"
import type { HandOffBase } from "../cards/plan/handOff"
import ComposerOutputView from "../turns/output/ComposerOutputView"
import StepOutputView from "../turns/output/StepOutputView"
import type { Answering } from "../useAnswer"
import type { Stopping } from "../useStop"
import Folded from "./Folded"
import { type Raised, raisedLine } from "./thread"

/** The presses on whatever is owed, as the page builds them for the step tab. */
export interface ComposeGate {
  readonly actions: ReactNode
  readonly answering: Answering | undefined
  readonly planning: PlanGate | undefined
  /** The press that ends the check in flight over the newest document. */
  readonly cancelling: Stopping | undefined
}

/** The stop on a running check, and nothing that answers a gate. */
const checkOnly = (gate: ComposeGate | undefined): ComposeGate => ({
  actions: undefined,
  answering: undefined,
  planning: undefined,
  cancelling: gate?.cancelling,
})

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
      atGate={raised.atGate}
      approved={undefined}
      run={raised.run}
      cancelling={gate?.cancelling}
    />
  ) : (
    <ComposerOutputView
      output={raised.output}
      actions={gate?.actions}
      answering={gate?.answering}
      answered={raised.answered}
      planning={gate?.planning}
      atGate={raised.atGate}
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
  /**
   * The page's presses for its trak's gate. This decides which reach the card: all of
   * them on the thing owed, the stop alone on a document whose check is still running, and
   * none on anything settled.
   */
  readonly gate: ComposeGate | undefined
  readonly agents: readonly AgentDto[]
  readonly handOffBase: HandOffBase | undefined
}): ReactNode => {
  const checking = raised._tag === "Step" && raised.run?.phase === "running"
  const presses = raised.owed ? gate : checking ? checkOnly(gate) : undefined
  const card = (
    <RaisedCard raised={raised} gate={presses} agents={agents} handOffBase={handOffBase} />
  )
  // Open while owed, and while its check runs: the console is the live thing on the row.
  if (raised.owed || checking) return <li className="min-w-0 pl-8">{card}</li>
  return <Folded line={raisedLine(raised)}>{card}</Folded>
}

export default RaisedView
