/**
 * A blue segment travelling the edge of a running step's card, clockwise.
 *
 * **A dash on an SVG outline, not `Plate`'s conic gradient.** A gradient turning about the
 * centre lights whatever its wedge covers, which on a square plate is one stretch of edge.
 * On a card several times wider than it is tall, a wedge pointed at a short side spills
 * onto the long sides above and below it at once, and the ring reads as two lines closing
 * on each other. A dash along the outline is one segment at every aspect ratio.
 *
 * **`pathLength` is 100**, so the dash is a fixed share of the perimeter and one lap takes
 * the same time on a phone card and a desktop one; `--animate-circuit` moves it one lap.
 *
 * The SVG is 1.5px larger than the card's padding box on every side, as the chase it
 * replaced was, so its outer edge lies half a pixel outside the card's 1px border. The
 * stroke is 3px on the SVG's own edge and the SVG clips the outer half, leaving 1.5px
 * inside; the card's content is painted over anything further in. `rx` is
 * `--radius-surface` plus that half pixel — an SVG attribute cannot read the token.
 */

import type { ReactNode } from "react"

const RunningEdge = (): ReactNode => (
  <svg
    aria-hidden
    className="pointer-events-none absolute -left-[1.5px] -top-[1.5px] h-[calc(100%+3px)] w-[calc(100%+3px)] text-tone-working"
  >
    <rect
      width="100%"
      height="100%"
      rx={6.5}
      pathLength={100}
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeDasharray="16 84"
      className="animate-circuit"
    />
  </svg>
)

export default RunningEdge
