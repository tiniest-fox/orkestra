/**
 * The Compose tab: the trak's history and its conversation with the composer as one
 * thread — each position a card, in plan order, holding what it raised and the talk said
 * beside it.
 *
 * **A card's size is its state** — `card.ts` decides which. What needs a person, runs or
 * stopped is an open card (`StepCard`); what ran is one line (`StepLine`); what nothing has
 * reached is a dashed line.
 *
 * **Talk with the composer sits inside the card it was said beside** — `talk.ts` places
 * it — and the stopped notice, or the engine's block, inside the card the trak stands at.
 *
 * **A trak started with `@agent` opens with the person's words**, as the first thing on the
 * thread — `opening.ts` says which traks — so every thread starts with what was typed.
 *
 * **The standing card's head floats at the top once the card has scrolled away above.**
 * Inside the card it pins by `sticky`, which holds it within the card's box; the copy is
 * what keeps it in view after that. Zero-height, so drawing it moves nothing under it.
 */

import { type ReactNode, useState } from "react"
import type { AgentDto, TrakDetailDto } from "../../../api/types"
import type { HandOffBase } from "../cards/plan/handOff"
import type { Band } from "../family/family"
import { cardShape } from "./card"
import type { CardPresses } from "./CardContent"
import CardHeader from "./CardHeader"
import type { ComposeGate } from "./RaisedView"
import StepCard from "./StepCard"
import StepLine from "./StepLine"
import Said from "../turns/output/Said"
import { openingWords } from "./opening"
import { talkByItem } from "./talk"
import type { ComposeActs } from "./TalkView"
import { composeThread, standingIndex } from "./thread"
import { useGoneAbove } from "./useGoneAbove"

/** Nothing said beside a position. */
const NO_TALK: readonly never[] = []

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
   * the notice's place with its Resume. It ends the card the trak stands at, which is
   * where it stopped; with no position standing, it closes the thread.
   */
  readonly notice: ReactNode
  /** Open a position on its own tab. */
  readonly onPick: (key: string) => void
}): ReactNode => {
  const [card, setCard] = useState<HTMLElement | null>(null)
  const gone = useGoneAbove(card)
  const thread = composeThread(bands)
  if (thread.length === 0)
    return (
      <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
        {notice}
        <p className="text-sm text-fg-subtle">
          The orchestrator has not planned this trak yet. Its plan and every step it runs will show
          here.
        </p>
      </div>
    )
  const stands = standingIndex(thread)
  const talk = talkByItem(thread, trak, stands)
  const live = trak.custody.holder !== undefined
  const presses: CardPresses = { gate, acts, agents, handOffBase, onPick }
  const standing = thread[stands]
  const opened = openingWords(trak.log)
  const floats =
    gone && standing !== undefined && cardShape(standing.spot.row) === "open" ? standing : undefined
  return (
    <div className="relative min-w-0 px-3 py-3">
      {floats !== undefined && (
        <div className="sticky top-0 z-30 h-0">
          <div className="absolute inset-x-0 top-0 rounded-surface border border-border bg-surface shadow-menu">
            <CardHeader
              spot={floats.spot}
              live={live && floats.spot.row.status === "running"}
              onPick={onPick}
            />
          </div>
        </div>
      )}
      <ol aria-label="Compose thread" className="flex min-w-0 flex-col gap-1.5">
        {opened !== undefined && (
          <li className="mb-1.5 flex min-w-0 justify-end pl-10 max-sm:pl-0">
            <Said text={opened.text} attachments={opened.attachments} />
          </li>
        )}
        {thread.map((item, at) => {
          const shape = cardShape(item.spot.row)
          const said = talk.get(at) ?? NO_TALK
          const here = at === stands ? notice : undefined
          return (
            <li key={item.spot.key} className={`min-w-0 ${shape === "open" ? "my-1" : ""}`}>
              {shape === "open" ? (
                <StepCard
                  item={item}
                  live={live}
                  talk={said}
                  notice={here}
                  presses={presses}
                  cardRef={at === stands ? setCard : undefined}
                />
              ) : (
                <StepLine
                  item={item}
                  ghost={shape === "ghost"}
                  talk={said}
                  notice={here}
                  presses={presses}
                />
              )}
            </li>
          )
        })}
        {stands === -1 && notice !== undefined && <li className="min-w-0 pl-8">{notice}</li>}
      </ol>
    </div>
  )
}

export default ComposeTab
