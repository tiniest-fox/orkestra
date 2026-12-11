/**
 * What a card on the Compose thread holds under its head, after whatever its state adds:
 * each thing the position raised, the talk with the composer said beside it, and the
 * stopped notice where the trak stopped here. Every card takes the same three, so a
 * position's raised items and talk stay inside its own card whatever its size.
 */

import type { ReactNode } from "react"
import type { AgentDto } from "../../../api/types"
import type { HandOffBase } from "../cards/plan/handOff"
import RaisedView, { type ComposeGate } from "./RaisedView"
import type { Talk } from "./talk"
import TalkView, { type ComposeActs } from "./TalkView"
import type { ComposeItem } from "./thread"

/** What every card hands down unchanged, from the page. */
export interface CardPresses {
  readonly gate: ComposeGate | undefined
  readonly acts: ComposeActs | undefined
  readonly agents: readonly AgentDto[]
  readonly handOffBase: HandOffBase
  /** Open a position on its own tab. */
  readonly onPick: (key: string) => void
}

const CardContent = ({
  item,
  talk,
  notice,
  presses,
}: {
  readonly item: ComposeItem
  readonly talk: readonly Talk[]
  /** The stopped notice or the engine's block, on the card the trak stands at alone. */
  readonly notice: ReactNode
  readonly presses: CardPresses
}): ReactNode => {
  const { gate, acts, agents, handOffBase } = presses
  return (
    <>
      {item.raised.length > 0 && (
        <ul className="flex min-w-0 flex-col gap-1">
          {item.raised.map((raised, i) => (
            <RaisedView
              // oxlint-disable-next-line react/no-array-index-key -- a position's raised list only grows
              key={i}
              raised={raised}
              gate={gate}
              agents={agents}
              handOffBase={handOffBase}
            />
          ))}
        </ul>
      )}
      {talk.length > 0 && (
        <ul aria-label="Talk with the orchestrator" className="flex min-w-0 flex-col gap-2">
          {talk.map((said) => (
            <TalkView
              key={said.key}
              talk={said}
              row={item.spot.row}
              agents={agents}
              handOffBase={handOffBase}
              acts={acts}
            />
          ))}
        </ul>
      )}
      {/* Last, because it is the newest thing that happened to the trak. */}
      {notice === undefined ? undefined : <div className="min-w-0 pl-8">{notice}</div>}
    </>
  )
}

export default CardContent
