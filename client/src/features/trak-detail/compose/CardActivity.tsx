/**
 * What a running position is doing, inside its open card: the newest few groups of the
 * step tab's own activity rows, the top fading, and under them the lines the step tab
 * draws while the engine works beside the turn — the seam, a reattaching sandbox, and the
 * preparation still running.
 *
 * **Never empty.** A turn that has written nothing yet shows the step tab's setting-up
 * line where there is one; with none, one line saying the turn is starting, so a card
 * that has just opened does not read as broken.
 */

import type { ReactNode } from "react"
import type { Spot } from "../family/family"
import { inFlightAt } from "../tokens/usage"
import PreparingLine from "../turns/output/PreparingLine"
import Reattaching from "../turns/output/Reattaching"
import SeamLine from "../turns/output/SeamLine"
import TurnRows from "../turns/TurnRows"
import { recentGroups } from "./card"

/** The engine's work beside this row's turn, as `StepPane` reads it for the live row. */
const besideTurn = (spot: Spot) => {
  const { trak } = spot
  const turn = trak.inFlight
  return {
    seam: trak.seam,
    stopping: trak.state._tag === "Stopping",
    reattaching: turn === undefined || !inFlightAt(turn, spot.row) ? undefined : turn.reattaching,
    // At `Preparing` the engine's block says this instead, and it is the card's notice.
    preparing: trak.state._tag === "Preparing" ? undefined : trak.preparing,
  }
}

const CardActivity = ({
  spot,
  live,
  quiet,
}: {
  readonly spot: Spot
  /** Whether something is driving the turn. */
  readonly live: boolean
  /** Something else in the card already says what is happening — the engine's block. */
  readonly quiet: boolean
}): ReactNode => {
  const rows = recentGroups(spot.row, live)
  const beside = live ? besideTurn(spot) : undefined
  const engine =
    beside !== undefined &&
    (beside.seam !== undefined ||
      beside.stopping ||
      beside.reattaching !== undefined ||
      beside.preparing !== undefined)
  return (
    <>
      {rows.length > 0 && (
        <ol
          aria-label="Newest activity"
          className="flex max-h-36 min-w-0 flex-col justify-end gap-2 overflow-hidden pl-8 [mask-image:linear-gradient(to_bottom,transparent,black_30%)]"
        >
          <TurnRows rows={rows} live={live} stopJob={undefined} />
        </ol>
      )}
      {beside !== undefined && engine && (
        <div className="flex min-w-0 flex-col gap-2 pl-8">
          <SeamLine seam={beside.seam} stopping={beside.stopping} />
          <Reattaching reattaching={beside.reattaching} />
          <PreparingLine preparing={beside.preparing} />
        </div>
      )}
      {rows.length === 0 && !engine && !quiet && live && (
        <p role="status" className="pl-8 text-sm text-fg-muted">
          Starting the turn…
        </p>
      )}
    </>
  )
}

export default CardActivity
