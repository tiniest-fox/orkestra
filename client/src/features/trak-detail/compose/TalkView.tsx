/**
 * One piece of talk with the composer under a step on the Compose thread: a person's
 * words on the Compose bar, the composer's reply, a plan it proposed beside the step, or
 * work it proposed for a new trak.
 *
 * A person's words are the bubble every message to an agent takes, outlined while no
 * conversation turn has read them; the composer's reply is the agent's own bubble.
 */

import type { ReactNode } from "react"
import type { AgentDto } from "../../../api/types"
import type { MapRow } from "../family/rows"
import type { HandOffBase } from "../cards/plan/handOff"
import AgentMessage from "../turns/activity/AgentMessage"
import Said from "../turns/output/Said"
import HandOffView from "./HandOffView"
import MidStepView from "./MidStepView"
import type { Talk } from "./talk"
import type { MidStepApproval } from "./useApproveMidStep"
import type { HandingOff } from "./useHandOff"

/** The presses on talk: a waiting plan's Approve, and a hand-off's Open and Keep. */
export interface ComposeActs {
  readonly approval: MidStepApproval | undefined
  readonly deciding: HandingOff | undefined
}

const TalkView = ({
  talk,
  row,
  agents,
  handOffBase,
  acts,
}: {
  readonly talk: Talk
  /** The row it hangs under, which for a plan is the step it was proposed beside. */
  readonly row: MapRow
  readonly agents: readonly AgentDto[]
  readonly handOffBase: HandOffBase
  readonly acts: ComposeActs | undefined
}): ReactNode => {
  switch (talk._tag) {
    case "Asked":
      return (
        <li className="flex min-w-0 justify-end pl-10 max-sm:pl-0">
          <Said text={talk.message} waiting={talk.waiting} />
        </li>
      )
    case "Replied":
      if (talk.text !== undefined)
        return (
          <li className="min-w-0 pl-8">
            <AgentMessage text={talk.text} />
          </li>
        )
      return (
        <li
          className={`min-w-0 pl-9 font-mono text-2xs ${
            talk.failed === undefined ? "text-tone-working" : "text-tone-bad"
          }`}
        >
          {talk.live
            ? "The orchestrator is answering…"
            : talk.failed === undefined
              ? "The orchestrator answered without words"
              : `The orchestrator could not answer · ${talk.failed}`}
        </li>
      )
    case "Plan":
      return (
        <MidStepView
          plan={talk.plan}
          row={row}
          agents={agents}
          handOffBase={handOffBase}
          approval={acts?.approval}
        />
      )
    case "HandOff":
      return <HandOffView handOff={talk.handOff} base={handOffBase} deciding={acts?.deciding} />
  }
}

export default TalkView
