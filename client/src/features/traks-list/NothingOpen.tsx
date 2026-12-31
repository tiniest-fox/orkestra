import type { ReactNode } from "react"
import { Archive } from "lucide-react"
import BlockedDoor, { MUTED } from "../../components/BlockedDoor"
import Button from "../../components/Button"
import EmptyState from "../../components/EmptyState"
import type { Early } from "../../format/early"
import type { StartBlock } from "../../slots"

/**
 * What the list says when everything on it is put away: `EmptyState`, drawn where the
 * sections would be, above the archived header.
 *
 * The shell rather than a bare sentence, so this reads as the same kind of thing as the
 * page's other three empty states rather than a fourth appearance — the same graphic,
 * the same measure, and the one press that puts something live here in its action slot.
 *
 * `TrakSections` decides when it is drawn — no section filed, no hold standing — and
 * this component decides nothing: a lid a person shut, or the forge's hold, are facts
 * it never sees.
 *
 * The button is a link to the same place the app bar's goes and spends nothing by
 * itself — the form it opens is where a trak is started. Where a host has turned that door
 * off, it is muted the way the app bar's is, and opens the host's answer under it.
 */
const NothingOpen = ({
  trakOff,
  early,
}: {
  readonly trakOff: StartBlock | undefined
  /** Whether the door still waits for the live list, on a page drawn before its engine answers. */
  readonly early: Early | undefined
}): ReactNode => (
  <EmptyState
    icon={Archive}
    title="Nothing in hand"
    action={
      trakOff === undefined || early === "waiting" ? (
        <Button to="/traks/new" size="sm" early={early}>
          New Trak
        </Button>
      ) : (
        <BlockedDoor block={trakOff} at="below-center">
          {(press) => (
            <span className={MUTED}>
              <Button size="sm" {...press}>
                New Trak
              </Button>
            </span>
          )}
        </BlockedDoor>
      )
    }
  >
    Everything here is put away — the archive below counts them. A new trak is what would put
    something live on this page.
  </EmptyState>
)

export default NothingOpen
