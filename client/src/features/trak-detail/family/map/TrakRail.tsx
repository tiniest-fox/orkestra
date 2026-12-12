/**
 * Every position of the plan, as marks down the drawer's left edge.
 *
 * **What it is for is orientation, not navigation** — though it does both. Reading a
 * transcript, nothing on the screen said whether you were at the second position of six or
 * the last: `StepBar` dropped its counter deliberately (a step's number is the engine's own
 * and 0-based, so *step 0 of 6* read as the zeroth). This is that answer, at rest, on every
 * surface but the orchestrator's thread — which draws every one of these positions as a
 * card, so beside it the strip was a second copy. `TrakDetailPage` slides it out there and
 * back on the way off; it stays mounted, and `Rail` carries what that costs.
 *
 * **It is labelled *Positions*.** The thread holds the same items under the same names, so
 * without a label of its own a screen reader meets one list twice with no way to tell which
 * is which.
 *
 * **The guide stops at a spawn and picks up after it**, which is the whole of what says
 * *these ran at once*: a continuous line through a parallel block would draw the opposite.
 * Drawn per slot rather than once down the rail, because a single absolute line cannot know
 * that anything branches.
 */

import type { ReactNode } from "react"
import { useLayoutEffect, useRef } from "react"
import type { Band } from "../family"
import RailMark from "./RailMark"
import RailSpawn from "./RailSpawn"

const TrakRail = ({
  bands,
  at: picked,
  onPick,
}: {
  readonly bands: readonly Band[]
  /** The picked spot's key — `family.ts`'s, so a spawn's piece can be the current one. */
  readonly at: string | undefined
  readonly onPick: (key: string) => void
}): ReactNode => {
  /**
   * Keep the live position on screen.
   *
   * **Not a nicety — it is what pays for the arrows being gone.** A re-composed plan is
   * longer than the rail is tall, so without this a trak whose current position has
   * scrolled out has no visible way back to it and no `next` to press either.
   *
   * A `useLayoutEffect` in a presentational file, which `client-style`'s table otherwise
   * reads as banned: the same exception `DrawerPane` and `Field` take, and for the same
   * reason. It measures and moves one box, that box is this component's own, and a frame
   * painted before it is a visible jump. Nothing outside the ref is touched.
   *
   * Found by `aria-current` rather than by a ref on the live mark, because the live mark
   * is sometimes a plate this file draws and sometimes a tile `RailSpawn` does — one
   * query answers both, where a ref would have to be threaded through a component that
   * has no other reason to know about it.
   */
  const box = useRef<HTMLOListElement>(null)
  useLayoutEffect(() => {
    box.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: "nearest" })
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- each dependency is a trigger: it changes the DOM this effect measures or scrolls
  }, [picked])

  return (
    <ol ref={box} aria-label="Positions" className="flex flex-col items-center">
      {bands.map((band, i) =>
        band.columns.length === 0 ? (
          <li key={band.spot.key} className="relative flex items-center justify-center py-1">
            {/* Behind the plate, so the mark paints over it, which is the
              reason nothing here is measured against a row's height. Trimmed at the ends
              of a run: a slot next to a spawn is an end of the line even mid-plan. */}
            <span
              aria-hidden
              className="pointer-events-none absolute left-1/2 w-px bg-guide"
              style={{
                top: i === 0 || bands[i - 1]?.columns.length !== 0 ? "50%" : 0,
                bottom: i === bands.length - 1 || bands[i + 1]?.columns.length !== 0 ? "50%" : 0,
              }}
            />
            <RailMark spot={band.spot} current={band.spot.key === picked} onPick={onPick} />
          </li>
        ) : (
          <RailSpawn key={band.spot.key} columns={band.columns} at={picked ?? ""} onPick={onPick} />
        ),
      )}
    </ol>
  )
}

export default TrakRail
