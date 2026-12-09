/**
 * The Compose tab: the trak's history and its conversation with the composer as one
 * thread — each position a row on a rail, in plan order, with what it raised under it, and
 * the position at work pinned in view.
 *
 * **Talk with the composer hangs under the step it was said beside**, after what that step
 * raised — `talk.ts` places it.
 *
 * **One list, flat.** A row and the things it raised are siblings on the rail rather than
 * a row wrapping them, because the pinned row's `sticky` holds it inside its parent's box,
 * and the parent has to be the whole thread for it to stay in view at both ends.
 */

import type { ReactNode } from "react"
import type { AgentDto, TrakDetailDto } from "../../../api/types"
import type { HandOffBase } from "../cards/plan/handOff"
import type { Band } from "../family/family"
import ComposeStepRow from "./ComposeStepRow"
import RaisedView, { type ComposeGate } from "./RaisedView"
import { talkByItem } from "./talk"
import TalkView, { type ComposeActs } from "./TalkView"
import { composeThread, standingIndex } from "./thread"

const ComposeTab = ({
  trak,
  bands,
  gate,
  acts,
  agents,
  handOffBase,
  notice,
  onPick,
}: {
  /** The page's own trak, whose composer the talk is with. */
  readonly trak: TrakDetailDto
  readonly bands: readonly Band[]
  /** The presses on the one thing owed, where the page's own trak is at a gate. */
  readonly gate: ComposeGate | undefined
  /** The presses on the talk, where the viewer may make them. */
  readonly acts: ComposeActs | undefined
  readonly agents: readonly AgentDto[]
  readonly handOffBase: HandOffBase | undefined
  /**
   * Why the page's trak stopped, and the press out of it — the step tab's stopped notice,
   * or the engine's block where the engine was interrupted mid-command and the block takes
   * the notice's place with its Resume. It closes the row the trak stands at, which is
   * where it stopped; with no row standing, it closes the thread.
   */
  readonly notice: ReactNode
  /** Open a position on its own tab. */
  readonly onPick: (key: string) => void
}): ReactNode => {
  const thread = composeThread(bands)
  if (thread.length === 0)
    return (
      <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
        {notice}
        <p className="text-sm text-fg-subtle">
          The composer has not planned this trak yet. Its plan and every step it runs will show
          here.
        </p>
      </div>
    )
  const stands = standingIndex(thread)
  const talk = talkByItem(thread, trak, stands)
  const closing =
    notice === undefined
      ? []
      : [
          <li key="notice" className="min-w-0 pl-8">
            {notice}
          </li>,
        ]
  return (
    <div className="relative min-w-0 px-3 py-3">
      {/* The rail, through the plates' centers, under every row: the list's padding, the
          row's edge and padding, and half a plate. */}
      <span aria-hidden className="absolute inset-y-3 left-[33px] w-px bg-border" />
      <ol aria-label="Compose thread" className="relative flex min-w-0 flex-col gap-2">
        {thread.flatMap((item, at) =>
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
                gate={gate}
                agents={agents}
                handOffBase={handOffBase}
              />
            )),
            (talk.get(at) ?? []).map((said) => (
              <TalkView
                key={said.key}
                talk={said}
                row={item.spot.row}
                agents={agents}
                handOffBase={handOffBase}
                acts={acts}
              />
            )),
            at === stands ? closing : [],
          ),
        )}
        {stands === -1 && closing}
      </ol>
    </div>
  )
}

export default ComposeTab
