import type { ReactNode } from "react"
import type { Shape } from "./Skeleton"
import Skeleton, { shapePad } from "./Skeleton"
import StateBand, { Rule } from "./StateBand"
import type { BandProps } from "./StateBand"

/**
 * A region with nothing in it, saying why — the same shell for every reason.
 *
 * Three of the four view states in `client-style` come out of here: the first load,
 * the empty result, and the failure with no data to fall back on. They differ by a
 * tone, an icon and a sentence, and in nothing else, which is the point — a list that
 * is loading and a list that is empty follow each other within a second, and a page
 * that redraws between them reads as a flicker.
 *
 * The fourth state — a refetch that failed while data is still on screen — is
 * deliberately **not** this. The rows are still true and must not be covered or pushed
 * down, so it stays a one-line strip at its call site.
 *
 * **The message interrupts the ghosts rather than floating over them**, so the shape is
 * visibly continuing past the thing that says the region is empty. The band takes
 * `canvas` and a rule top and bottom: it is not a card, and giving it a surface would
 * make it one.
 *
 * **The graphic is the only thing that carries the tone.** Title and sentence stay in
 * the text colours, so an error is legible before it is red — and `role="alert"` rather
 * than the colour is what actually reports it.
 *
 * The action is a **slot**: this component never knows what a button does, and there is
 * nothing here that could spend money on its own. Pass one `<Button>`, or two.
 *
 * **Two of its frames move, because on those two something is coming.** The first load,
 * and `tone="working"` — the engine running a `git` or a setup script with no agent at the
 * position. Both run a segment along the band's top rule and the working one turns its
 * glyph; the still frames — nothing yet, nothing here, could not load — gain none of it,
 * because nothing is on its way to them. Motion is the only thing that says the wait is
 * still going: no elapsed count and no "longer than usual" wording, by decision.
 *
 * **A stated band always carries a sentence under its heading.** A heading on its own
 * looked awkward at every width it was tried at, so `children` is required rather than
 * optional, and a command keeps its place under the sentence.
 */

type Shared = {
  /** Which region this is filling. The ghosts and the gutter both follow it. */
  readonly shape?: Shape
}

/**
 * `loading` is required on this half and absent from the other, which is what lets
 * `"loading" in props` narrow — the same reason `Button` declares `to` this way. An
 * optional flag on both halves narrows nothing, and `title` stops resolving.
 */
type Loading = Shared & { readonly loading: true }

type Stated = Shared & Omit<BandProps, "shape">

/**
 * The band before its words are known: a disc with nothing in it, and one heavier bar over
 * two lighter ones. Two weights rather than three bars of one, because the band it stands
 * for has two weights of word — a heading and the sentence under it — and a placeholder
 * that does not say so sets the reader up for the wrong shape.
 *
 * **The bars are percentages of a column that mirrors the stated band's** — `min-w-0
 * flex-1`, capped at the same `56ch` the words get — rather than fixed widths. Fixed
 * widths shipped first, with `max-w-full` meant to cut them down on a phone, and the cap
 * never bound: a percentage `max-width` resolves against the *containing block*, and a
 * shrink-to-fit flex item is as wide as its content, so the cap equalled the thing it was
 * capping. The band stayed 396px wide at 375 and the list scrolled sideways by the
 * difference. `Skeleton`'s `DecisionGhost` carries the same rule from the other direction.
 *
 * Percentages rather than `min-w-0` alone, because a fixed bar still contributes its
 * width to every ancestor's min-content size — a grid item or a `max-content` box above
 * it grows to fit and the overrun comes back one level up. A percentage contributes
 * nothing, so nothing above can be pushed. `phone.spec.ts` measures the list.
 */
const WordsGhost = (): ReactNode => (
  <span aria-hidden className="flex min-w-0 max-w-[56ch] flex-1 flex-col gap-3 py-1 opacity-60">
    <span className="block h-3 w-[57%] rounded-control bg-surface-2" />
    <span className="flex flex-col gap-2">
      <span className="block h-2 w-[71%] rounded-control bg-surface-2" />
      <span className="block h-2 w-[43%] rounded-control bg-surface-2" />
    </span>
  </span>
)

export default function EmptyState(props: Loading | Stated) {
  const shape = props.shape ?? "rows"
  /** Two rows of ghosts read as a list; one block reads as a turn. */
  const head = shape === "rows" ? 2 : 1

  if ("loading" in props)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {/* The ghosts are `aria-hidden`, so without this the state is silent. */}
        <span role="status" className="sr-only">
          Loading…
        </span>
        <Skeleton shape={shape} count={head} pulse />
        {/* The band exists before its words do, or a trak you just started runs one idiom
            for a second and a different one after the first poll lands. */}
        <div className="bg-canvas">
          <Rule live />
          <div className={`flex items-start gap-3 py-14 ${shapePad[shape]}`}>
            <span aria-hidden className="size-10 shrink-0 rounded-pill bg-surface-2 opacity-60" />
            <WordsGhost />
          </div>
          <Rule live={false} />
        </div>
        <Skeleton shape={shape} count={2} offset={head} fade pulse />
      </div>
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Skeleton shape={shape} count={head} />
      <StateBand {...props} shape={shape} />
      <Skeleton shape={shape} count={2} offset={head} fade />
    </div>
  )
}
