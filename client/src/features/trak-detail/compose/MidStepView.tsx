/**
 * A plan the composer proposed while a step ran, under that step on the Compose thread.
 *
 * Open, with its Approve, while it waits beside the step still running — the real plan
 * card, its first entry the running step and what approving does to it. Otherwise folded
 * to the line `midStepFace` writes, opening to the same card with no press: a plan whose
 * step finished first goes back to the composer through the step's own gate, and the
 * reworked plan stands at the ordinary plan gate further down the thread.
 */

import type { ReactNode } from "react"
import { Check } from "lucide-react"
import type { AgentDto, MidStepPlanDto } from "../../../api/types"
import Button from "../../../components/Button"
import { elapsedText } from "../../../format/activity"
import { useSecond } from "../../../hooks/useSecond"
import type { MapRow } from "../family/rows"
import ProposalCard from "../cards/plan/ProposalCard"
import type { HandOffBase } from "../cards/plan/handOff"
import Folded from "./Folded"
import type { MidStepApproval } from "./useApproveMidStep"
import { midStepFace, runningWords } from "./midStep"
import RunningEntry from "./RunningEntry"
import { rowSpan } from "./thread"

const MidStepView = ({
  plan,
  row,
  agents,
  handOffBase,
  approval,
}: {
  readonly plan: MidStepPlanDto
  /** The row of the step the plan was proposed beside. */
  readonly row: MapRow
  readonly agents: readonly AgentDto[]
  readonly handOffBase: HandOffBase | undefined
  /** The Approve that applies a waiting plan beside its running step; absent for a watcher. */
  readonly approval: MidStepApproval | undefined
}): ReactNode => {
  const face = midStepFace(plan, row.status, row.title)
  const live = face._tag === "Open"
  const now = useSecond(live) * 1000
  const span = rowSpan(row)
  const clock = live && span !== undefined ? elapsedText(span.from, now) : undefined
  const card = (
    <ProposalCard
      proposal={plan.proposal}
      atGate={undefined}
      handOffBase={handOffBase}
      opened={undefined}
      agents={agents}
      running={
        <RunningEntry
          row={row}
          fate={plan.running}
          words={runningWords(plan, row.status, row.title, clock)}
          clock={clock}
        />
      }
      presses={
        live && approval !== undefined ? (
          <Button
            size="sm"
            icon={Check}
            busy={approval.isPending}
            disabled={approval.disabled}
            onClick={() => {
              approval.approve(plan.id)
            }}
          >
            Approve
          </Button>
        ) : undefined
      }
    />
  )
  if (face._tag === "Line") return <Folded line={face.line}>{card}</Folded>
  return (
    <li className="flex min-w-0 flex-col gap-1 pl-8">
      {card}
      {approval?.said === undefined ? undefined : (
        <p role="alert" className="min-w-0 whitespace-pre-wrap break-words text-sm text-tone-bad">
          {approval.said}
        </p>
      )}
    </li>
  )
}

export default MidStepView
