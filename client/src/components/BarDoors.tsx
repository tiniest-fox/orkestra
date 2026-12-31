/**
 * What the app bar's slot holds: search, the project's openers, and New Trak. The chrome
 * draws it over the live page, and `RememberedTrakList` over a saved copy, whose presses do
 * nothing.
 *
 * **On a phone it is search alone, as a glyph.** The bar keeps the mark, the word and search
 * there, and the list's dock carries the door to a new trak, under the thumb. CSS hides the
 * rest rather than the prop, since the dock is the list page's own.
 *
 * **A door whose every choice a host has blocked stays in place, muted**, and its press
 * opens the host's answer under it (`BlockedDoor`) rather than a page that would send the
 * person back.
 *
 * **Before the project's engine answers, New Trak is off** — `early` — and says nothing: a
 * host's block is drawn only once the door could open.
 */

import type { ReactNode } from "react"
import { Plus, Search } from "lucide-react"
import { paletteChord } from "../hooks/usePalette"
import type { Early } from "../format/early"
import type { StartBlock } from "../slots"
import BlockedDoor, { MUTED } from "./BlockedDoor"
import Button from "./Button"
import PhoneSearch from "./PhoneSearch"

const BarDoors = ({
  phone,
  onSearch,
  openers,
  off,
  early,
}: {
  readonly phone: boolean
  readonly onSearch: () => void
  readonly openers?: ReactNode
  /** The host's answer where the door to a new trak is off. */
  readonly off: StartBlock | undefined
  readonly early: Early | undefined
}): ReactNode => (
  <span className="flex items-center gap-2">
    {phone ? (
      <PhoneSearch onSearch={onSearch} />
    ) : (
      <Button
        size="sm"
        variant="quiet"
        icon={Search}
        kbd={paletteChord.hint}
        onClick={onSearch}
        aria-label="Search traks and files"
      />
    )}
    <span className="flex items-center gap-2 max-sm:hidden">
      {openers}
      {off === undefined || early === "waiting" ? (
        <Button to="/traks/new" size="sm" icon={Plus} early={early}>
          New Trak
        </Button>
      ) : (
        <BlockedDoor block={off} at="below-end">
          {(press) => (
            <span className={MUTED}>
              <Button size="sm" icon={Plus} {...press}>
                New Trak
              </Button>
            </span>
          )}
        </BlockedDoor>
      )}
    </span>
  </span>
)

export default BarDoors
