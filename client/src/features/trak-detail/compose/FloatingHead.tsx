/**
 * The standing card's head, floated at the top of the Compose thread once the card has
 * scrolled away above. Inside the card the head pins by `sticky`, which holds it within the
 * card's box; this copy is what keeps it in view after that. Zero-height, so drawing it
 * moves nothing under it.
 */

import type { ReactNode } from "react"
import type { Spot } from "../family/family"
import CardHeader from "./CardHeader"

const FloatingHead = ({
  spot,
  live,
  onPick,
}: {
  readonly spot: Spot
  readonly live: boolean
  readonly onPick: (key: string) => void
}): ReactNode => (
  <div className="sticky top-0 z-30 h-0">
    <div className="absolute inset-x-0 top-0 rounded-surface border border-border bg-surface shadow-menu">
      <CardHeader spot={spot} live={live} onPick={onPick} />
    </div>
  </div>
)

export default FloatingHead
