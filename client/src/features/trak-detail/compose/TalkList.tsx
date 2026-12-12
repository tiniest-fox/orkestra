/**
 * The talk said beside a step, on the Compose thread's own background after the step's
 * card — never inside it, where a reply from the composer would read as the step's own. An
 * item of the thread's list, and nothing where nothing was said.
 */

import type { ReactNode } from "react"
import type { MapRow } from "../family/rows"
import type { CardPresses } from "./CardContent"
import type { Placed } from "./talk"
import TalkView from "./TalkView"

const TalkList = ({
  talk,
  row,
  presses,
}: {
  readonly talk: readonly Placed[]
  /** The step it was said beside, which a mid-step plan names as its running entry. */
  readonly row: MapRow
  readonly presses: CardPresses
}): ReactNode =>
  talk.length === 0 ? undefined : (
    <li className="min-w-0">
      <ul aria-label="Talk with the orchestrator" className="flex min-w-0 flex-col gap-2 py-1">
        {talk.map(({ talk: said }) => (
          <TalkView
            key={said.key}
            talk={said}
            row={row}
            agents={presses.agents}
            handOffBase={presses.handOffBase}
            acts={presses.acts}
          />
        ))}
      </ul>
    </li>
  )

export default TalkList
