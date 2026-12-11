/**
 * The head of an open card on the Compose thread: the plate, the key and the label, how
 * long it has run, the model, and what it spent. The floating copy over the thread is this
 * same component.
 *
 * The key and the label are the press into the position's own tab. Not the whole head: the
 * context line under the meter is a press of its own.
 */

import type { ReactNode } from "react"
import { elapsedText } from "../../../format/activity"
import { useSecond } from "../../../hooks/useSecond"
import type { Spot } from "../family/family"
import StepMark from "../family/map/StepMark"
import ModelToken from "../ModelToken"
import Elapsed from "../turns/activity/Elapsed"
import { cardKey, cardTitle } from "./card"
import CardMeter from "./CardMeter"
import { rowSpan } from "./thread"

const CardHeader = ({
  spot,
  live,
  onPick,
}: {
  readonly spot: Spot
  /** Whether the position is running with something driving it — the clock ticks. */
  readonly live: boolean
  readonly onPick: (key: string) => void
}): ReactNode => {
  const { row } = spot
  const now = useSecond(live) * 1000
  const span = rowSpan(row)
  const time = span === undefined ? undefined : elapsedText(span.from, live ? now : span.to)
  return (
    <div className="flex min-w-0 flex-col gap-1 px-3 py-2.5">
      <div className="flex min-w-0 items-start gap-2">
        <StepMark row={row} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-w-0 items-baseline gap-2">
            <button
              type="button"
              onClick={() => {
                onPick(row.key)
              }}
              className="flex min-w-0 flex-1 items-baseline gap-2 rounded-control text-left hover:bg-hover-row max-sm:min-h-11"
            >
              <span className="shrink-0 font-mono text-sm text-fg-subtle">{cardKey(row)}</span>
              <span className="min-w-0 flex-1 truncate text-base font-medium text-fg">
                {cardTitle(row)}
              </span>
            </button>
            {time === undefined ? undefined : live ? (
              <Elapsed text={time} />
            ) : (
              <span className="shrink-0 font-mono text-2xs text-fg-subtle">{time}</span>
            )}
          </div>
          {row.model !== undefined && (
            <span className="flex min-w-0">
              <ModelToken model={row.model} effort={row.effort} />
            </span>
          )}
        </div>
      </div>
      <div className="pl-8">
        <CardMeter spot={spot} thin={false} />
      </div>
    </div>
  )
}

export default CardHeader
