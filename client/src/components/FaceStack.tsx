/**
 * The people in a trak or goal as overlapping faces, then `+n` past `max` — the header's
 * actions row, a goal's header and a row on the traks list. A face is a monogram, as
 * `Avatar` draws every person; the logins are the label, since the faces are the only
 * thing on that line saying who is in.
 */

import type { ReactNode } from "react"
import Avatar from "./Avatar"

/** How far each face tucks under the one before — less on the small disc, whose letter it would cover. */
const OVERLAP: Record<"sm" | "md", string> = { sm: "-ml-0.5", md: "-ml-1.5" }

const FaceStack = ({
  logins,
  max,
  size = "md",
}: {
  readonly logins: readonly string[]
  /** How many faces before the rest become a count. */
  readonly max: number
  readonly size?: "sm" | "md"
}): ReactNode => {
  const shown = logins.slice(0, max)
  const rest = logins.length - shown.length
  return logins.length === 0 ? null : (
    <span
      role="img"
      className="flex shrink-0 items-center"
      aria-label={`In it: ${logins.map((l) => `@${l}`).join(", ")}`}
    >
      {shown.map((login, at) => (
        <span key={login} aria-hidden className={at === 0 ? "" : OVERLAP[size]}>
          <span className="block rounded-pill ring-2 ring-surface">
            <Avatar who={login} size={size} monogram />
          </span>
        </span>
      ))}
      {rest > 0 && (
        <span aria-hidden className="ml-1 text-2xs text-fg-subtle">
          +{String(rest)}
        </span>
      )}
    </span>
  )
}

export default FaceStack
