/**
 * Every position of the plan, as marks down the drawer's left edge.
 *
 * **What it is for is orientation, not navigation** — though it does both. Reading a
 * transcript, nothing on the screen said whether you were at the second position of six or
 * the last: `StepBar` dropped its counter deliberately (a step's number is the engine's own
 * and 0-based, so *step 0 of 6* read as the zeroth). This is that answer, at rest, on every
 * desk surface.
 *
 * **A mark's details are a hover away**, and a focus away for a keyboard: `RailCard` beside
 * the mark, with the composer's short title for the position. That card is why this draws
 * its own `Rail` rather than being handed one: it has to sit outside the strip. Found through the press's
 * `data-spot` rather than a handler on each mark, so a spawn's tiles — which `RailSpawn`
 * draws — get the same card without a prop threaded through it.
 *
 * **A press on a mark that takes a note for the composer pins its card open** with the note
 * field in it, beside the position the press also picks — the running step or a later
 * top-level step, as the engine's `noteable` says, or one already holding a note. A spawn
 * has no plate of its own here, so its note is left from the phone's directive row.
 *
 * **It is labelled *Positions*.** The phone's strip holds the same items under the same
 * names, and a list with no name of its own reads as nothing in particular.
 *
 * **The guide stops at a spawn and picks up after it**, which is the whole of what says
 * *these ran at once*: a continuous line through a parallel block would draw the opposite.
 * Drawn per slot rather than once down the rail, because a single absolute line cannot know
 * that anything branches.
 */

import type { FocusEvent, KeyboardEvent, ReactNode, SyntheticEvent } from "react"
import { useLayoutEffect, useRef, useState } from "react"
import { type Band, type Spot, walk } from "../family"
import Rail from "../../../../components/Rail"
import type { Noting } from "../../useNote"
import NoteField from "./NoteField"
import RailCard from "./RailCard"
import RailMark from "./RailMark"
import RailSpawn from "./RailSpawn"

/** The position whose card is up, and where it stands in the viewport. */
interface Shown {
  readonly spot: Spot
  readonly left: number
  readonly top: number
}

/** The gap between a mark's right edge and its card. */
const GAP = 8

/** The position a hovered or focused press is for, and its card's place beside it. */
const shownFor = (bands: readonly Band[], target: EventTarget): Shown | undefined => {
  const press = target instanceof Element ? target.closest("[data-spot]") : null
  if (press === null) return undefined
  const spot = walk(bands).find((s) => s.key === press.getAttribute("data-spot"))
  if (spot === undefined) return undefined
  const box = press.getBoundingClientRect()
  return { spot, left: box.right + GAP, top: box.top + box.height / 2 }
}

/** Is the spot a top-level plan entry with a plate of its own — a step, never a spawn's piece? */
const notedSpot = (bands: readonly Band[], key: string): boolean =>
  bands.some((b) => b.columns.length === 0 && b.spot.key === key && b.spot.row.kind === "step")

/**
 * One top-level position's plate, on the line that runs down the rail. The line sits behind
 * the plate, so the mark paints over it, which is the reason nothing here is measured
 * against a row's height. It is trimmed at the ends of a run: a slot next to a spawn is an
 * end of the line even mid-plan.
 */
const RailStop = ({
  bands,
  i,
  current,
  onPick,
  noted,
}: {
  readonly bands: readonly Band[]
  readonly i: number
  readonly current: boolean
  readonly onPick: (key: string) => void
  /** A note for the composer waits on this position. */
  readonly noted: boolean
}): ReactNode => {
  const band = bands[i]
  if (band === undefined) return undefined
  return (
    <li className="relative flex items-center justify-center py-1">
      <span
        aria-hidden
        className="pointer-events-none absolute left-1/2 w-px bg-guide"
        style={{
          top: i === 0 || bands[i - 1]?.columns.length !== 0 ? "50%" : 0,
          bottom: i === bands.length - 1 || bands[i + 1]?.columns.length !== 0 ? "50%" : 0,
        }}
      />
      <RailMark spot={band.spot} current={current} onPick={onPick} noted={noted} />
    </li>
  )
}

/**
 * The card beside the rail: the pinned one holding a note's field, else the hover card.
 * Outside the strip, not only outside the list: `Rail`'s `mask-image` fades its foot by
 * masking everything it holds, `fixed` descendants included, so a card inside it is cut to
 * the strip's 48px. `fixed`, so its place in the row moves nothing.
 */
const RailCards = ({
  pinned,
  shown,
  noting,
  onUnpin,
}: {
  readonly pinned: Shown | undefined
  readonly shown: Shown | undefined
  readonly noting: Noting | undefined
  readonly onUnpin: () => void
}): ReactNode =>
  pinned !== undefined && noting !== undefined ? (
    <RailCard row={pinned.spot.row} left={pinned.left} top={pinned.top} onClose={onUnpin}>
      <NoteField
        key={pinned.spot.key}
        at={pinned.spot.row.at}
        name={pinned.spot.row.title}
        noting={noting}
        phone={false}
        onDone={onUnpin}
      />
    </RailCard>
  ) : shown === undefined ? undefined : (
    <RailCard row={shown.spot.row} left={shown.left} top={shown.top} />
  )

const TrakRail = ({
  bands,
  at: picked,
  onPick,
  noting,
}: {
  readonly bands: readonly Band[]
  /** The picked spot's key — `family.ts`'s, so a spawn's piece can be the current one. */
  readonly at: string | undefined
  readonly onPick: (key: string) => void
  /** Notes for the composer, where the viewer may leave one. */
  readonly noting?: Noting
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

  const [shown, setShown] = useState<Shown | undefined>(undefined)
  const [pinned, setPinned] = useState<Shown | undefined>(undefined)
  const show = (event: SyntheticEvent): void => {
    setShown(shownFor(bands, event.target))
  }
  // A press pins the card of a position that takes a note, and a second press on it, or one
  // on any other mark, lets it go.
  const pin = (event: SyntheticEvent): void => {
    const hit = shownFor(bands, event.target)
    const takes =
      hit !== undefined &&
      noting !== undefined &&
      notedSpot(bands, hit.spot.key) &&
      (noting.offered(hit.spot.row.at) || noting.noteAt(hit.spot.row.at) !== undefined)
    setPinned(takes && pinned?.spot.key !== hit.spot.key ? hit : undefined)
  }
  const hide = (): void => {
    setShown(undefined)
  }

  // Ranked as a band rather than the card as a panel: the pane beside the rail comes later
  // in the tree, so its pinned card headers would paint over a card of equal rank — the
  // layering table in `components/README.md`.
  return (
    <div className="relative z-20 flex">
      <Rail>
        <ol
          ref={box}
          aria-label="Positions"
          className="flex flex-col items-center"
          onMouseOver={show}
          onClick={pin}
          onFocus={show}
          onMouseLeave={hide}
          // Focus moving from one mark to the next lands as the next one's `focus`; only focus
          // leaving the rail takes the card down.
          onBlur={(event: FocusEvent) => {
            if (!(
              event.relatedTarget instanceof Node &&
              event.currentTarget.contains(event.relatedTarget)
            ))
              hide()
          }}
          // Scrolling the rail moves the mark out from under a card measured where it was.
          onWheel={hide}
          // Dismissable without moving, as a hover card owes a keyboard.
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key === "Escape") hide()
          }}
        >
          {bands.map((band, i) =>
            band.columns.length === 0 ? (
              <RailStop
                key={band.spot.key}
                bands={bands}
                i={i}
                current={band.spot.key === picked}
                onPick={onPick}
                noted={noting?.noteAt(band.spot.row.at) !== undefined}
              />
            ) : (
              <RailSpawn
                key={band.spot.key}
                columns={band.columns}
                at={picked ?? ""}
                onPick={onPick}
              />
            ),
          )}
        </ol>
      </Rail>
      {/* Outside the strip, not only outside the list: `Rail`'s `mask-image` fades its foot
          by masking everything it holds, `fixed` descendants included, so a card inside it
          is cut to the strip's 48px. `fixed`, so its place in the row moves nothing. */}
      <RailCards
        pinned={pinned}
        shown={shown}
        noting={noting}
        onUnpin={() => {
          setPinned(undefined)
        }}
      />
    </div>
  )
}

export default TrakRail
