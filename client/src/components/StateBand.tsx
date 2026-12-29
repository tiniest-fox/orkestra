import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import type { Tone } from "../format/tone"
import { toneFill, toneInk } from "../format/tone"
import type { Shape } from "./Skeleton"
import { shapePad } from "./Skeleton"

/**
 * The stated band by itself: a disc, a heading and a sentence on `canvas` between two rules,
 * with no ghosts around it. `EmptyState` lays it between its ghosts; the rail page's waiting
 * screen lays it over a list. Everything it looks like is argued in `EmptyState`.
 */
export interface BandProps {
  /** Which region it interrupts, for the gutter. */
  readonly shape: Shape
  readonly tone?: Tone
  /** A `lucide-react` component, not a name. */
  readonly icon: LucideIcon
  readonly title: string
  /**
   * The explanation. One or two sentences — this is not a place for a paragraph, and
   * never nothing: a heading alone is the shape the two-line rule above was written
   * against.
   */
  readonly children: ReactNode
  /** Shown on its own line, set in mono on a plate: something to type or to copy. */
  readonly command?: string
  /** A `<Button>`, or two. Nothing is wired from here. */
  readonly action?: ReactNode
  /**
   * A block under the presses — what a failed start printed — at the band's full width
   * rather than the words' measure, which a log line would wrap at every few words.
   */
  readonly under?: ReactNode
}

/**
 * The band's top rule: a hairline, or — while something is coming — a 2px track with a
 * segment running it. The bottom rule stays the hairline either way.
 *
 * **The segment is `w-1/3` and `styles.css`'s `travel` keyframe ends at `300%`, and those
 * are one number** — see the token. Under `motion-reduce` nothing is missing, only
 * stopped: the track keeps its weight and the segment its colour, parked at the middle of
 * the track rather than at either end. An edge is where a cycle begins and ends, so a
 * segment resting there reads as an animation that stalled instead of one that was never
 * asked to run. `33.5%` is what centres a third.
 */
export const Rule = ({ live }: { readonly live: boolean }): ReactNode =>
  live ? (
    <div aria-hidden className="relative h-0.5 overflow-hidden bg-border">
      <span className="absolute inset-y-0 w-1/3 animate-advance bg-taper text-tone-working opacity-55 motion-reduce:left-[33.5%] motion-reduce:animate-none" />
    </div>
  ) : (
    <div aria-hidden className="border-t border-border" />
  )

const StateBand = ({
  shape,
  tone = "neutral",
  icon: Icon,
  title,
  command,
  action,
  under,
  children,
}: BandProps): ReactNode => {
  /** The one stated band where something is on its way — the engine's own work. */
  const live = tone === "working"
  return (
    <div
      // An alert announces itself the moment it appears, which is exactly what a
      // failure owes a reader who is not looking at the colour.
      role={tone === "bad" ? "alert" : undefined}
      className="bg-canvas"
    >
      <Rule live={live} />
      <div className={`flex items-start gap-3 py-14 ${shapePad[shape]}`}>
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-pill ${toneFill[tone]} ${toneInk[tone]}`}
        >
          {/* Every act's glyph turns, the ones with an up included — put on the panel
              as a setting and kept by looking at it. */}
          <Icon
            size={16}
            aria-hidden
            className={live ? "animate-turn motion-reduce:animate-none" : undefined}
          />
        </span>
        {/* The column takes the band's width so `under` can; the sentence keeps its own
            measure, which is what the column's cap used to give it. */}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="max-w-[56ch] text-balance text-base text-fg-muted">{children}</p>
          {command === undefined ? null : (
            <code className="rounded-control bg-surface-2 px-2 py-1 font-mono text-sm text-fg">
              {command}
            </code>
          )}
          {action === undefined ? null : (
            // Wrapping, so two presses wider than a phone's column stack rather than widen it.
            <div className="flex flex-wrap items-center gap-2 pt-1">{action}</div>
          )}
          {under}
        </div>
      </div>
      <Rule live={false} />
    </div>
  )
}

export default StateBand
