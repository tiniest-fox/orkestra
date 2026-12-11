/**
 * The band at the foot of the phone's list: a pill holding the door to a new trak, under the
 * thumb, with the project checkout's four tabs either side of it.
 *
 * On a phone the list's chrome moves to the foot — the top bar keeps the mark and the
 * word, and the action lives where a thumb already is. The shape is a 56px band, and one
 * pill 102×56, centred and raised 16px above it, in a 110px slot. Each half of the band
 * takes what is left; `TraksListPage` renders this only below the breakpoint and owes the
 * scroller the band and the overhang back, or the last row sits under them.
 *
 * **One door.** A new trak opens on the empty trak, where whatever is typed goes to the
 * orchestrator and `@agent` starts a step instead, so a question and a piece of work start
 * from the same press.
 *
 * **The pill is the accent's one appearance on the list.** A row's right-hand side is
 * a chevron, never a button, precisely so that this stays the only filled thing on
 * screen — put an accent fill back on a row and the dock stops reading as *the* action.
 *
 * **The band either side of the pill is the project checkout's**, which the caller hands
 * in as `left` and `right`, two tabs each: processes and Files, then every CLI's plan usage
 * and the git action. `above` is a row over the band, for a notice that rises by itself; it
 * pays the pill's overhang back in padding, or the pill would cover its last line.
 *
 * A raised pill is a shape `Button` does not draw, and it is drawn here rather than
 * widened into the system because the phone rounds chose it for this one place; a
 * second caller is what would move it to `components/`.
 */

import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { Plus } from "lucide-react"
import type { StartBlock } from "../../slots"
import type { DoorsOff } from "../../hooks/useStartDoors"
import BlockedDoor, { MUTED } from "../../components/BlockedDoor"

const PILL =
  "inline-flex flex-1 items-center justify-center rounded-pill bg-accent text-accent-ink transition-colors"

/**
 * The door: a link, or — where a host has turned the door off — the same pill muted, whose
 * press opens the host's answer over it. The pill rounds its own ends, because the popover
 * must not be clipped by an `overflow-hidden` on a wrapper.
 */
const Door = ({ off }: { readonly off: StartBlock | undefined }): ReactNode =>
  off === undefined ? (
    <Link to="/traks/new" aria-label="New Trak" className={`${PILL} hover:bg-accent-hover`}>
      <Plus size={20} aria-hidden />
    </Link>
  ) : (
    <BlockedDoor block={off} at="above-center" grow>
      {(press) => (
        <button type="button" aria-label="New Trak" {...press} className={`${PILL} ${MUTED}`}>
          <Plus size={20} aria-hidden />
        </button>
      )}
    </BlockedDoor>
  )

/** A slot the caller filled — `false` is what a guarded expression leaves in one. */
const present = (slot: ReactNode): boolean => slot !== undefined && slot !== false

const Dock = ({
  left,
  right,
  above,
  off,
}: {
  readonly left?: ReactNode
  readonly right?: ReactNode
  readonly above?: ReactNode
  /** The host's answer where every choice the page offers is blocked — the door is off. */
  readonly off: DoorsOff
}): ReactNode => (
  <nav
    aria-label="Start a trak"
    className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface pb-safe-b"
  >
    {present(above) && <div className="border-b border-border px-4 pt-3 pb-7">{above}</div>}
    <div className="relative flex h-14 items-stretch">
      <span className="flex min-w-0 flex-1">{left}</span>
      <span aria-hidden className="w-27.5 shrink-0" />
      <span className="flex min-w-0 flex-1">{right}</span>
      <span className="absolute -top-4 left-1/2 inline-flex h-14 w-25.5 -translate-x-1/2 rounded-pill shadow-menu">
        <Door off={off.trak} />
      </span>
    </div>
  </nav>
)

export default Dock
