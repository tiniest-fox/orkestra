/**
 * One position on the Compose thread: its plate, its name and the composer's sentence for
 * it, its model, how long it has run, and what it spent.
 *
 * **The name says which agent, once.** A row's title is the plan entry's key, whose suffix
 * is the agent, so no second line repeats it and there is no status line: the plate says
 * how the position is going.
 *
 * **A running row pins, by `sticky` with both edges set.** Its siblings are the rest of the
 * thread, so it stays in view while the thread scrolls past it above or below, and leaves
 * with the thread rather than with a card around it — which is why what it raised is drawn
 * beside it on the rail rather than inside its box. Only then does it carry the shadow and
 * the window onto its newest activity: four rows, newest at the foot, at a fixed height so
 * the pinned row never changes size as lines arrive. A phone folds it to its two lines —
 * the window is the step tab's job there, one tap away.
 *
 * The whole row is the press into that position's own tab.
 */

import type { ReactNode } from "react"
import type { TrakDetailDto } from "../../../api/types"
import { elapsedText } from "../../../format/activity"
import { recentActivity } from "../../../format/transcriptRows"
import { useSecond } from "../../../hooks/useSecond"
import type { Spot } from "../family/family"
import StepMark from "../family/map/StepMark"
import Elapsed from "../turns/activity/Elapsed"
import { percentOf } from "../tokens/squares"
import { stepUsage, tokens } from "../tokens/usage"
import { rowSpan } from "./thread"

/** How many activity rows the pinned window holds. */
const WINDOW = 4

/** Each line keyed by its words and how many times they came before, since two runs can
 *  read alike. */
const keyedLines = (
  lines: readonly string[],
): readonly { readonly key: string; readonly words: string }[] => {
  const seen = new Map<string, number>()
  return lines.map((words) => {
    const nth = (seen.get(words) ?? 0) + 1
    seen.set(words, nth)
    return { key: `${words}#${String(nth)}`, words }
  })
}

/** Spend and context, as the row's right-hand figures — nothing where nothing was measured. */
const usageWords = (spot: Spot, trak: TrakDetailDto): string | undefined => {
  const usage = stepUsage(spot.row, spot.trak.log, trak.inFlight)
  if (usage === undefined) return undefined
  const pct =
    usage.context === undefined ? undefined : percentOf(usage.context.used, usage.context.ceiling)
  return pct === undefined
    ? tokens(usage.spent)
    : `${tokens(usage.spent)} · ${String(pct)}% context`
}

const ComposeStepRow = ({
  spot,
  pinned,
  onPick,
}: {
  readonly spot: Spot
  /** The position the trak is working at now. */
  readonly pinned: boolean
  /** Open this position on its own tab. */
  readonly onPick: (key: string) => void
}): ReactNode => {
  const { row, trak } = spot
  const now = useSecond(pinned) * 1000
  const span = rowSpan(row)
  const time = span === undefined ? undefined : elapsedText(span.from, pinned ? now : span.to)
  const spent = usageWords(spot, trak)
  const activity = pinned ? recentActivity(row.turns.at(-1)?.entries ?? [], undefined, WINDOW) : []
  return (
    <li
      className={`relative min-w-0 ${pinned ? "sticky top-0 bottom-0 z-20" : ""}`}
      aria-current={pinned ? "step" : undefined}
    >
      <button
        type="button"
        onClick={() => {
          onPick(row.key)
        }}
        className={`flex w-full min-w-0 items-start gap-2 rounded-surface border border-border bg-surface px-2 py-2 text-left hover:bg-hover-row max-sm:min-h-11 ${
          pinned ? "shadow-menu" : ""
        }`}
      >
        <StepMark row={row} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="min-w-0 shrink truncate text-sm font-medium text-fg">{row.title}</span>
            <span className="min-w-0 flex-1 truncate text-sm text-fg-muted">{row.caption}</span>
            {time === undefined ? undefined : pinned ? (
              <Elapsed text={time} />
            ) : (
              <span className="shrink-0 font-mono text-2xs text-fg-subtle">{time}</span>
            )}
          </span>
          <span className="flex min-w-0 items-baseline gap-2 text-xs text-fg-subtle">
            <span className="min-w-0 truncate font-mono">{row.model ?? ""}</span>
            {spent === undefined ? undefined : (
              <span className="ml-auto shrink-0 font-mono">{spent}</span>
            )}
          </span>
          {pinned && (
            <span
              aria-label="Newest activity"
              className="mt-1 flex h-16 flex-col justify-end overflow-hidden text-xs leading-4 text-fg-muted [mask-image:linear-gradient(to_bottom,transparent,black_45%)] max-sm:hidden"
            >
              {keyedLines(activity).map(({ key, words }) => (
                <span key={key} className="truncate">
                  {words}
                </span>
              ))}
            </span>
          )}
        </span>
      </button>
    </li>
  )
}

export default ComposeStepRow
