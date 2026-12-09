/**
 * The Compose tab: the trak's history and its conversation with the composer as one
 * thread — each position a row on a rail, in plan order, with what it raised under it, and
 * the position at work pinned in view.
 *
 * **One list, flat.** A row and the things it raised are siblings on the rail rather than
 * a row wrapping them, because the pinned row's `sticky` holds it inside its parent's box,
 * and the parent has to be the whole thread for it to stay in view at both ends.
 */

import type { ReactNode } from "react"
import type { AgentDto } from "../../../api/types"
import type { HandOffBase } from "../cards/plan/handOff"
import type { Band } from "../family/family"
import ComposeStepRow from "./ComposeStepRow"
import RaisedView, { type ComposeGate } from "./RaisedView"
import { composeThread } from "./thread"

const ComposeTab = ({
  bands,
  gate,
  agents,
  handOffBase,
  onPick,
}: {
  readonly bands: readonly Band[]
  /** The presses on the one thing owed, where the page's own trak is at a gate. */
  readonly gate: ComposeGate | undefined
  readonly agents: readonly AgentDto[]
  readonly handOffBase: HandOffBase | undefined
  /** Open a position on its own tab. */
  readonly onPick: (key: string) => void
}): ReactNode => {
  const thread = composeThread(bands)
  if (thread.length === 0)
    return (
      <p className="px-4 py-3 text-sm text-fg-subtle">
        The composer has not planned this trak yet. Its plan and every step it runs will show here.
      </p>
    )
  return (
    <div className="relative min-w-0 px-3 py-3">
      {/* The rail, through the plates' centers, under every row: the list's padding, the
          row's edge and padding, and half a plate. */}
      <span aria-hidden className="absolute inset-y-3 left-[33px] w-px bg-border" />
      <ol aria-label="Compose thread" className="relative flex min-w-0 flex-col gap-2">
        {thread.flatMap((item) =>
          [
            <ComposeStepRow
              key={item.spot.key}
              spot={item.spot}
              pinned={item.pinned}
              onPick={onPick}
            />,
          ].concat(
            item.raised.map((raised, i) => (
              <RaisedView
                key={`${item.spot.key}:${String(i)}`}
                raised={raised}
                gate={raised.owed ? gate : undefined}
                agents={agents}
                handOffBase={handOffBase}
              />
            )),
          ),
        )}
      </ol>
    </div>
  )
}

export default ComposeTab
