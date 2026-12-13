/**
 * The Compose tab: the trak's history and its conversation with the composer as one
 * thread — each step a card, in plan order, holding what it raised, and the conversation
 * on the thread's own background between them.
 *
 * **A card's size is its state** — `card.ts` decides which. What needs a person, runs or
 * stopped is an open card (`StepCard`); what ran is one line (`StepLine`); what nothing has
 * reached is a dashed line.
 *
 * **The composer is never a card.** A run of it is conversation on the background
 * (`ComposerRow`), and talk said beside a step — `talk.ts` places it — follows that step's
 * card rather than going inside it, so a reply beside a running step is not read as the
 * step's own. **Nothing on the background is indented**: a reply, a run's activity and what
 * it raised start at the cards' own left edge, and only a card indents what it holds. The
 * stopped notice, or the engine's block, ends whatever the trak stands at.
 *
 * **Every thread opens with the person's words**, as the first thing on it — `opening.ts`
 * says which traks have them.
 *
 * **The standing card's head floats at the top once the card has scrolled away above** —
 * `FloatingHead`. A run of the composer has no card, so no head to float.
 */

import { Fragment, type ReactNode, useState } from "react"
import type { AgentDto, TrakDetailDto } from "../../../api/types"
import type { MapRow } from "../family/rows"
import type { HandOffBase } from "../cards/plan/handOff"
import type { Band } from "../family/family"
import { cardShape } from "./card"
import type { CardPresses } from "./CardContent"
import ComposerRow from "./ComposerRow"
import FloatingHead from "./FloatingHead"
import type { ComposeGate } from "./RaisedView"
import StepCard from "./StepCard"
import StepLine from "./StepLine"
import Said from "../turns/output/Said"
import { openingWords } from "./opening"
import { talkByItem } from "./talk"
import TalkList from "./TalkList"
import type { ComposeActs } from "./TalkView"
import { type ComposeItem, composeThread, standingIndex } from "./thread"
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
  const opened = openingWords(trak.log)
  const opening =
    opened === undefined ? undefined : (
      <li className="mb-1.5 flex min-w-0 justify-end pl-10 max-sm:pl-0">
        <Said text={opened.text} attachments={opened.attachments} />
      </li>
    )
  if (thread.length === 0)
    return (
      <div className="flex min-w-0 flex-col gap-2 px-4 py-3">
        {opening !== undefined && <ol aria-label="Compose thread">{opening}</ol>}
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
  const floats = gone ? openCard(thread[stands]) : undefined
  return (
    <div className="relative min-w-0 px-3 py-3">
      {floats !== undefined && (
        <FloatingHead
          spot={floats.spot}
          live={live && floats.spot.row.status === "running"}
          onPick={onPick}
        />
      )}
      <ol aria-label="Compose thread" className="flex min-w-0 flex-col gap-1.5">
        {opening}
        {thread.map((item, at) => {
          const shape = cardShape(item.spot.row)
          const said = talk.get(at) ?? NO_TALK
          const here = at === stands ? notice : undefined
          const { row } = item.spot
          if (row.kind !== "step" && shape !== "ghost")
            return (
              <li key={item.spot.key} className="min-w-0">
                <ComposerRow
                  item={item}
                  talk={said}
                  reason={againBecause(trak, row)}
                  live={live}
                  notice={here}
                  presses={presses}
                />
              </li>
            )
          return (
            <Fragment key={item.spot.key}>
              <li className={`min-w-0 ${shape === "open" ? "my-1" : ""}`}>
                {shape === "open" ? (
                  <StepCard
                    item={item}
                    live={live}
                    notice={here}
                    presses={presses}
                    cardRef={at === stands ? setCard : undefined}
                  />
                ) : (
                  <StepLine item={item} ghost={shape === "ghost"} notice={here} presses={presses} />
                )}
              </li>
              <TalkList talk={said} row={row} presses={presses} />
            </Fragment>
          )
        })}
        {stands === -1 && notice !== undefined && <li className="min-w-0">{notice}</li>}
      </ol>
    </div>
  )
}

/** The standing item where it is an open step card, whose head can float. */
const openCard = (item: ComposeItem | undefined): ComposeItem | undefined =>
  item !== undefined && item.spot.row.kind === "step" && cardShape(item.spot.row) === "open"
    ? item
    : undefined

/**
 * Why a re-run of the composer ran, where no person's words already say it — the row's
 * caption. A re-entry a person typed is their own bubble on the thread, so it has none.
 */
const againBecause = (trak: TrakDetailDto, row: MapRow): string | undefined => {
  if (row.kind !== "recompose") return undefined
  const entry = trak.plan?.steps[row.at]
  const why = entry?.type === "compose" ? entry.why : undefined
  if (why?._tag === "Reentered" && why.cause === undefined) return undefined
  const line = row.caption.trim().split("\n")[0] ?? ""
  return line === "" ? undefined : line
}

export default ComposeTab
