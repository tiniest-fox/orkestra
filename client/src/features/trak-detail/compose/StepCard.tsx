/**
 * An open card on the Compose thread: a position running, at its gate, failed, or stopped
 * — the states where something is happening or someone owes something.
 *
 * **Hairline everywhere, and one heavy edge**: a failed position's, in the bad tone. A
 * running one says so with the plate's travelling outline around the whole card instead,
 * and only while something drives it — a stopped one is the same card, still.
 *
 * **The head pins inside its own card**, by `sticky`, so it stays in view while the card's
 * content scrolls under it and leaves with the card. Once the card has gone above, the
 * thread floats a copy — `ComposeTab`.
 *
 * Under the head, what the state owns: a running position's newest activity, or what the
 * engine is doing to start its turn; then what it raised — the document with the gate's
 * presses, at a gate — the talk said beside it, and the stopped notice where the trak
 * stopped here.
 */

import type { ReactNode, Ref } from "react"
import { Chase } from "../../../components/Plate"
import CardActivity from "./CardActivity"
import CardContent, { type CardPresses } from "./CardContent"
import CardHeader from "./CardHeader"
import type { Talk } from "./talk"
import type { ComposeItem } from "./thread"

const StepCard = ({
  item,
  live,
  talk,
  notice,
  presses,
  cardRef,
}: {
  readonly item: ComposeItem
  /** Whether something drives the trak — a running position with nothing driving it stopped. */
  readonly live: boolean
  readonly talk: readonly Talk[]
  readonly notice: ReactNode
  readonly presses: CardPresses
  /** The card's node, for the thread to know when it has scrolled away. */
  readonly cardRef: Ref<HTMLElement> | undefined
}): ReactNode => {
  const { row } = item.spot
  const running = row.status === "running"
  const moving = running && live
  return (
    <article
      ref={cardRef}
      aria-label={row.title}
      aria-current={running ? "step" : undefined}
      className={`relative min-w-0 rounded-surface bg-surface ${
        row.status === "failed" ? "border-2 border-tone-bad" : "border border-border"
      } ${running || row.status === "gate" ? "shadow-menu" : ""}`}
    >
      {moving && (
        <span aria-hidden className="pointer-events-none absolute -inset-[1.5px] text-tone-working">
          <Chase radius="rounded-surface" tone="working" track={false} />
        </span>
      )}
      <div className="relative">
        <div className="sticky top-0 z-10 rounded-t-surface bg-surface">
          <CardHeader spot={item.spot} live={moving} onPick={presses.onPick} />
        </div>
        <div className="flex min-w-0 flex-col gap-2 rounded-b-surface border-t border-border bg-surface px-3 py-2.5">
          {running && <CardActivity spot={item.spot} live={live} quiet={notice !== undefined} />}
          <CardContent item={item} talk={talk} notice={notice} presses={presses} />
        </div>
      </div>
    </article>
  )
}

export default StepCard
