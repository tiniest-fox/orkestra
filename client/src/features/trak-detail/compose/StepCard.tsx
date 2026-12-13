/**
 * An open card on the Compose thread: a position running, at its gate, failed, or stopped
 * — the states where something is happening or someone owes something.
 *
 * **Hairline everywhere, and one heavy edge**: a failed position's, in the bad tone. A
 * running one says so with a blue segment travelling the whole card's edge instead —
 * `RunningEdge` — and only while something drives it; a stopped one is the same card, still.
 *
 * **The card indents its own content** to the title's column, past the head's mark. The
 * thread around it indents nothing, so talk on the background shares the card's left edge.
 *
 * **The head pins inside its own card**, by `sticky`, so it stays in view while the card's
 * content scrolls under it and leaves with the card. Once the card has gone above, the
 * thread floats a copy — `ComposeTab`.
 *
 * **A document card inside pins its own toolbar too** — `CardShell`, where the gate's
 * presses are — and both stick in the one box that scrolls. Both at the top, the toolbar
 * painted over the head and hid the key on a phone. So the card measures its head and
 * hands the height down as `--pin-top`, which `CardShell` pins under: the head, then the
 * presses. Measured rather than fixed, because the head grows a model line and a meter
 * only where the step has them.
 *
 * Under the head, what the state owns: a running position's newest activity, or what the
 * engine is doing to start its turn; then what it raised — the document with the gate's
 * presses, at a gate — and the stopped notice where the trak stopped here. What was said to
 * the composer beside it is drawn after the card, on the thread's background.
 */

import type { CSSProperties, ReactNode, Ref } from "react"
import { useLayoutEffect, useRef, useState } from "react"
import CardActivity from "./CardActivity"
import CardContent, { type CardPresses } from "./CardContent"
import CardHeader from "./CardHeader"
import RunningEdge from "./RunningEdge"
import type { ComposeItem } from "./thread"

const StepCard = ({
  item,
  live,
  notice,
  presses,
  cardRef,
}: {
  readonly item: ComposeItem
  /** Whether something drives the trak — a running position with nothing driving it stopped. */
  readonly live: boolean
  readonly notice: ReactNode
  readonly presses: CardPresses
  /** The card's node, for the thread to know when it has scrolled away. */
  readonly cardRef: Ref<HTMLElement> | undefined
}): ReactNode => {
  const { row } = item.spot
  const running = row.status === "running"
  const moving = running && live
  const head = useRef<HTMLDivElement>(null)
  // `undefined` until the layout effect has read the head, which is before the first paint.
  const [tall, setTall] = useState<number | undefined>(undefined)
  useLayoutEffect(() => {
    const node = head.current
    if (node === null) return undefined
    const measure = (): void => setTall(node.offsetHeight)
    measure()
    const watching = new ResizeObserver(measure)
    watching.observe(node)
    return () => watching.disconnect()
  }, [])
  // A custom property, which `CSSProperties` does not name — so the type says it here.
  const pinned: CSSProperties & { readonly "--pin-top"?: string } =
    tall === undefined ? {} : { "--pin-top": `${String(tall)}px` }
  return (
    <article
      ref={cardRef}
      aria-label={row.title}
      aria-current={running ? "step" : undefined}
      className={`relative min-w-0 rounded-surface bg-surface ${
        row.status === "failed" ? "border-2 border-tone-bad" : "border border-border"
      } ${running || row.status === "gate" ? "shadow-menu" : ""}`}
    >
      {moving && <RunningEdge />}
      <div className="relative">
        {/* Above anything pinned in the content, which slides under it rather than over. */}
        <div ref={head} className="sticky top-0 z-20 rounded-t-surface bg-surface">
          <CardHeader spot={item.spot} live={moving} onPick={presses.onPick} />
        </div>
        <div
          style={pinned}
          className="flex min-w-0 flex-col gap-2 rounded-b-surface border-t border-border bg-surface px-3 py-2.5"
        >
          {running && (
            <div className="flex min-w-0 flex-col gap-2 pl-8">
              <CardActivity spot={item.spot} live={live} quiet={notice !== undefined} />
            </div>
          )}
          <CardContent item={item} notice={notice} presses={presses} />
        </div>
      </div>
    </article>
  )
}

export default StepCard
