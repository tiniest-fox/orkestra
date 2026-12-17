/**
 * The foot of a live gate card for a viewer who may not answer it: who it waits on, and what
 * they are to do. It stands where the presses would be, so the card still reads as a gate
 * that is open — never as one nobody answered.
 */

import type { ReactNode } from "react"
import Avatar from "../../../../components/Avatar"

const WaitingFoot = ({
  owner,
  also,
  to,
}: {
  /** The owner's login, whose face leads the line. */
  readonly owner: string
  /** Everyone else who may answer it, by login. */
  readonly also: readonly string[]
  /** What the owner is to do — `answer`, `approve`, `approve the plan`, `allow it`. */
  readonly to: string
}): ReactNode => (
  <div className="flex items-center gap-2 border-t border-border pt-3 text-sm text-fg-muted">
    {/* 20px at a desk and 24px on a phone, which `Avatar`'s sizes do not hold. */}
    <span className="flex shrink-0 max-sm:*:size-6">
      <Avatar who={owner} />
    </span>
    <p className="min-w-0">
      Waiting on @{owner} to {to}
      {also.length === 0 ? undefined : (
        <span className="text-fg-subtle"> — or {also.map((login) => `@${login}`).join(", ")}</span>
      )}
    </p>
  </div>
)

export default WaitingFoot
