/**
 * A one-line card on the Compose thread: a position that ran, a spawn, or — dashed — one
 * nothing has reached yet.
 *
 * **The line's key and label are the press into the position's own tab**; what the position raised folds
 * under it and opens in place, beside the talk said there. A planned step shows its label
 * and nothing else: it has spent nothing and raised nothing, and **it is not a press** — a
 * step is a subagent a person opens once it has run, and before that its tab has nothing
 * to show.
 */

import type { ReactNode } from "react"
import { elapsedText } from "../../../format/activity"
import StepMark from "../family/map/StepMark"
import { cardKey, cardTitle } from "./card"
import CardContent, { type CardPresses } from "./CardContent"
import CardMeter from "./CardMeter"
import type { Talk } from "./talk"
import { type ComposeItem, rowSpan } from "./thread"

const StepLine = ({
  item,
  ghost,
  talk,
  notice,
  presses,
}: {
  readonly item: ComposeItem
  /** Nothing has reached it: dashed, and its label alone. */
  readonly ghost: boolean
  readonly talk: readonly Talk[]
  readonly notice: ReactNode
  readonly presses: CardPresses
}): ReactNode => {
  const { row } = item.spot
  const span = rowSpan(row)
  const time = span === undefined ? undefined : elapsedText(span.from, span.to)
  const content =
    item.raised.length > 0 || talk.length > 0 || notice !== undefined ? (
      <div className="flex min-w-0 flex-col gap-1 pb-1.5 pr-2.5">
        <CardContent item={item} talk={talk} notice={notice} presses={presses} />
      </div>
    ) : undefined
  const line = (
    <>
      <StepMark row={row} />
      <span className="shrink-0 font-mono text-sm text-fg-subtle">{cardKey(row)}</span>
      <span
        className={`min-w-0 flex-1 truncate text-sm ${ghost ? "text-fg-subtle" : "font-medium text-fg"}`}
      >
        {cardTitle(row)}
      </span>
      {time !== undefined && (
        <span className="shrink-0 font-mono text-2xs tabular-nums text-fg-subtle max-sm:hidden">
          {time}
        </span>
      )}
    </>
  )
  return (
    <div
      className={`flex min-w-0 flex-col rounded-surface border ${
        ghost ? "border-dashed border-fg-subtle/35" : "border-border bg-surface"
      }`}
    >
      <div className="flex min-w-0 items-center gap-2 px-2.5 py-1.5">
        {/* The press stops short of the meter: its context line is a press of its own. */}
        {ghost ? (
          <span className="flex min-w-0 flex-1 items-center gap-2 max-sm:min-h-11">{line}</span>
        ) : (
          <button
            type="button"
            onClick={() => {
              presses.onPick(row.key)
            }}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-control text-left hover:bg-hover-row max-sm:min-h-11"
          >
            {line}
          </button>
        )}
        {!ghost && <CardMeter spot={item.spot} thin />}
      </div>
      {content}
    </div>
  )
}

export default StepLine
