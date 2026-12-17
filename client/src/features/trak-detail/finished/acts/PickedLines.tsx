/**
 * What has been ticked on the pull-request half, as named lines, each with its own remove —
 * the desk's box draws them, and so does a phone's Ask more sheet. Named lines rather than a
 * count, because the row a tick is on can be several folds away by the time the sentence is
 * written. Removing a line is the same act as unticking its row.
 *
 * How tall the list may grow is the caller's: the desk's box sits in the pinned band and
 * caps it, and the sheet scrolls as a whole.
 */

import type { ReactNode } from "react"
import { X } from "lucide-react"
import Button from "../../../../components/Button"
import type { Picked } from "../../pull-request/picks/reentryBody"

const PickedLines = ({
  picked,
  disabled,
  onRemove,
}: {
  readonly picked: readonly Picked[]
  readonly disabled: boolean
  readonly onRemove: (key: string) => void
}): ReactNode =>
  picked.map((one) => (
    <span key={one.key} className="flex min-w-0 items-center gap-2 text-sm text-fg-muted">
      <span className="min-w-0 flex-1 truncate">{one.label}</span>
      <Button
        variant="ghost"
        size="sm"
        icon={X}
        aria-label={`Remove ${one.label}`}
        disabled={disabled}
        onClick={() => {
          onRemove(one.key)
        }}
      />
    </span>
  ))

export default PickedLines
