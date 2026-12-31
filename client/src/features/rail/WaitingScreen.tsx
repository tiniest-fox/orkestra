/**
 * What a host draws where a project's client will be, while the project's engine starts, for a
 * project whose own page it cannot serve yet — one it marks `remembered` is framed instead: the
 * project's remembered trak list, greyed and still, or placeholder rows where there is no
 * copy to draw — and over either, one band saying the project is starting.
 *
 * **A host's client may render it alone**, at an address the engine will answer once it is up.
 * It needs no provider and no rail around it, fills the nearest positioned ancestor — the
 * window where there is none — and asks for nothing. `list` is false for any page but the
 * trak list: a trak or a goal never shows the greyed list, even where a copy exists.
 *
 * **The band lies over what is behind it**, a third of the way down, so nothing moves when it
 * goes. The words are the same whatever the host has said of the boot.
 *
 * **`leaving` is the change to awake**, drawn over the live client for `FADE_MS`. Over a
 * greyed list the copy is replaced by a veil that greys the live page exactly as the copy was
 * greyed — canvas at 55% over a page is that page at 45% — and fades, so the list turns from
 * grey to color in place. The placeholder rows go at once. Nothing here takes a press by then.
 */

import type { ReactNode } from "react"
import { PlugZap } from "lucide-react"
import { frameBase } from "../../api/frame"
import Skeleton from "../../components/Skeleton"
import StateBand from "../../components/StateBand"
import { usePhone } from "../../hooks/usePhone"
import { useSignedInPerson } from "../../slots"
import RememberedTrakList from "../traks-list/RememberedTrakList"
import { useTrakListCopy } from "./useTrakListCopy"

/** More rows than any window is tall; the pane clips them and the fade ends at its foot. */
const ROWS = 60

const FADING = "animate-leave motion-reduce:hidden"

const WaitingScreen = ({
  name,
  href,
  list,
  leaving = false,
}: {
  /** The project's name. */
  readonly name: string
  /** Where the project's client is served, which its copy is kept under; relative to the page. */
  readonly href: string | undefined
  /** Whether the page being waited for is the trak list, so its copy may be drawn. */
  readonly list: boolean
  /** The client under this has drawn: fade off it. */
  readonly leaving?: boolean
}): ReactNode => {
  const phone = usePhone()
  const person = useSignedInPerson()
  const copy = useTrakListCopy(list && href !== undefined ? frameBase(href) : undefined, person)
  return (
    <div
      className={`absolute inset-0 overflow-clip ${leaving ? "pointer-events-none" : "bg-canvas"}`}
    >
      {!leaving && copy === undefined && (
        <div className="grid h-full grid-rows-[minmax(0,1fr)]">
          <Skeleton shape="rows" count={ROWS} fade pulse />
        </div>
      )}
      {!leaving && copy !== undefined && (
        // The filter is also what holds the list's fixed bars to this box, not the window.
        <div inert className="absolute inset-0 overflow-clip opacity-45 grayscale **:animate-none!">
          <RememberedTrakList copy={copy} phone={phone} />
        </div>
      )}
      {leaving && copy !== undefined && (
        <div aria-hidden className={`absolute inset-0 bg-canvas/55 backdrop-grayscale ${FADING}`} />
      )}
      <div role="status" className={`absolute inset-x-0 top-[34%] ${leaving ? FADING : ""}`}>
        <StateBand shape="rows" tone="working" icon={PlugZap} title={`Starting ${name}`}>
          Waiting for its engine to answer.
        </StateBand>
      </div>
    </div>
  )
}

export default WaitingScreen
