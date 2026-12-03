/**
 * Who approved a document, and when, inside the card it is about — `HeldBand`'s place, for
 * `UnattendedBand`'s reason: inside the card the subject is structural.
 *
 * **Drawn only once the trak's root has been shared.** Before that every press is the
 * owner's, and naming them on every card would say what nobody asked. The face is the
 * presser's, and *You* is the viewer's own.
 */

import type { ReactNode } from "react"
import Avatar from "../../../../components/Avatar"
import { clockOf } from "../../../../format/hostWhen"
import type { Face } from "../../viewer"

const ApprovedBand = ({
  face,
  at,
}: {
  readonly face: Face
  /** When the press landed, where the log recorded it. */
  readonly at: number | undefined
}): ReactNode => (
  <div className="flex min-w-0 items-center gap-2 border-b border-border p-2.5 text-sm text-fg-muted">
    <Avatar who={face.login} size="sm" />
    <span className="min-w-0 truncate">
      Approved by {face.you ? "You" : `@${face.login}`}
      {at === undefined ? "" : ` · ${clockOf(at)}`}
    </span>
  </div>
)

export default ApprovedBand
