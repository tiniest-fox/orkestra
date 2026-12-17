/**
 * The faces press's content on a phone for a viewer in somebody else's trak: a dot holding
 * the viewer's role icon, in the place their own face would take, then everyone else's
 * faces, then a count past those. It stands in for the desk's role chip, which would cut
 * the title in a phone's title row.
 */

import type { ReactNode } from "react"
import { roleOf, type SharedLevel } from "../format/sharing"
import Avatar from "./Avatar"

/** How many other faces before the rest become a count — the dot makes the third disc. */
const SHOWN = 2

const RoleFaces = ({
  level,
  others,
}: {
  readonly level: SharedLevel
  /** Everyone in it but the viewer, by login. */
  readonly others: readonly string[]
}): ReactNode => {
  const { icon: Icon } = roleOf(level)
  const shown = others.slice(0, SHOWN)
  const rest = others.length - shown.length
  return (
    <>
      <span className="flex size-5 shrink-0 items-center justify-center rounded-pill bg-surface text-fg-subtle ring-1 ring-border">
        <Icon size={12} aria-hidden />
      </span>
      {shown.length === 0 ? undefined : (
        <span aria-hidden className="flex shrink-0 items-center">
          {shown.map((login, at) => (
            <span key={login} className={at === 0 ? "" : "-ml-1.5"}>
              {/* 22px, which `Avatar`'s sizes do not hold. */}
              <span className="block rounded-pill ring-2 ring-surface *:size-5.5">
                <Avatar who={login} monogram />
              </span>
            </span>
          ))}
        </span>
      )}
      {rest > 0 && (
        <span aria-hidden className="font-mono text-2xs text-fg-subtle">
          +{String(rest)}
        </span>
      )}
    </>
  )
}

export default RoleFaces
