/**
 * What a position spent, on its Compose card: the step page's own `SpendRow`, with the
 * `ContextLine` under it — nothing where nothing was measured.
 *
 * **A one-line card is thin**: the meter at a fixed width on a desk, and on a phone the
 * spend figure alone, since a line 375px wide has no room for the squares. The phone's
 * figure is the same number `SpendRow` leads with, so a size swap rather than a second
 * layout — a `max-sm:` variant, per `client-style`.
 */

import type { ReactNode } from "react"
import type { Spot } from "../family/family"
import ContextLine from "../tokens/ContextLine"
import SpendRow from "../tokens/SpendRow"
import { stepUsage, tokens } from "../tokens/usage"

const CardMeter = ({ spot, thin }: { readonly spot: Spot; readonly thin: boolean }): ReactNode => {
  const usage = stepUsage(spot.row, spot.trak.log, spot.trak.inFlight)
  if (usage === undefined) return undefined
  const meter = (
    <span className={`flex min-w-0 flex-col ${thin ? "w-36 shrink-0 max-sm:hidden" : ""}`}>
      <SpendRow usage={usage} />
      {usage.context !== undefined && (
        // `ContextLine` sits at the foot of a positioned box, as it does under the chat bar.
        <span className="relative block h-2">
          <ContextLine reading={usage.context} />
        </span>
      )}
    </span>
  )
  if (!thin) return meter
  return (
    <>
      {meter}
      <span className="shrink-0 font-mono text-2xs tabular-nums text-fg-subtle sm:hidden">
        {tokens(usage.spent)}
      </span>
    </>
  )
}

export default CardMeter
