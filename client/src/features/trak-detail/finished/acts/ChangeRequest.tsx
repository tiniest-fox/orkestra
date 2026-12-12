/**
 * The box above the press row, open whenever the trak at rest takes more work: what has
 * been ticked, the sentence to send with it, where it goes, and — at its foot — the send and
 * the way out, which `FinishedActs` hands in as `actions`. At a desk it sits inside the
 * pinned band so the send is on screen whenever the box is; on a phone it flows at the end
 * of the card, which `FinishedActs` says why.
 *
 * **It goes to the Orchestrator**, as the bar on its thread does, and the copy says so —
 * somebody who reads the box as a note to themselves will write one and it will become a
 * plan. `REENTRY_WORDS`, in `finished.ts` with the rest of this pane's copy.
 *
 * **One request carries all of it.** Ticking three things and writing one sentence sends a
 * single re-entry, not four, and `reentryBody` is where it becomes one string — composed by
 * the send `FinishedActs` hands in, off the same list and sentence drawn here.
 *
 * **At desk, what has been picked shows as named lines here, each with its own remove**,
 * rather than as a count or as the ticks alone: the row a tick is on can be several folds
 * away by the time the sentence is written. Removing a line is the same act as unticking its
 * row. **On a phone it is a count** at the right of the label line, with no list and no
 * remove: the chrome above the pane stays pinned there, and the box has to leave room for the
 * ticks above it, which are where unticking happens.
 *
 * `components/Field` rather than a `textarea`: it is the one control you type into here, it
 * grows with what is in it, and the chat bar already uses it.
 */

import type { ReactNode } from "react"
import { X } from "lucide-react"
import Button from "../../../../components/Button"
import Field from "../../../../components/Field"
import { pickedCount, REENTRY_WORDS } from "../finished"
import type { Picked } from "../../pull-request/picks/reentryBody"
import type { Changes } from "./useReenter"

/** The field's id, which its label names. */
const FIELD = "reentry"

const ChangeRequest = ({
  changes,
  picked,
  onRemove,
  phone,
  actions,
}: {
  /** Below the seam: a count of what is ticked rather than the named lines. */
  readonly phone: boolean
  readonly changes: Changes
  /** What was ticked on the pull-request half. Empty on a trak that has no pull request. */
  readonly picked: readonly Picked[]
  readonly onRemove: (key: string) => void
  /** The send and the way out, drawn at the foot beside where it goes. */
  readonly actions: ReactNode
}): ReactNode => {
  const words = REENTRY_WORDS
  const field = FIELD

  return (
    <div className="flex flex-col gap-2 rounded-surface border border-border bg-surface p-3">
      <div className="flex items-baseline gap-2">
        <label className="min-w-0 flex-1 text-sm font-medium text-fg" htmlFor={field}>
          {words.label}
        </label>
        {phone && picked.length > 0 && (
          <span className="shrink-0 text-sm text-fg-subtle">{pickedCount(picked.length)}</span>
        )}
      </div>
      {/* Two lines, then it scrolls in place: the box is in the pinned band, and a list
          that grew with every tick covered the card being ticked. */}
      {!phone && picked.length > 0 && (
        <div className="flex max-h-14 flex-col gap-2 overflow-y-auto max-sm:max-h-24">
          {picked.map((one) => (
            <span key={one.key} className="flex min-w-0 items-center gap-2 text-sm text-fg-muted">
              <span className="min-w-0 flex-1 truncate">{one.label}</span>
              <Button
                variant="ghost"
                size="sm"
                icon={X}
                aria-label={`Remove ${one.label}`}
                disabled={changes.disabled}
                onClick={() => {
                  onRemove(one.key)
                }}
              />
            </span>
          ))}
        </div>
      )}
      <Field
        id={field}
        label={words.label}
        value={changes.what}
        onChange={changes.write}
        disabled={changes.disabled}
        placeholder={words.placeholder}
      />
      {/* The line keeps a readable width and the presses wrap under it, rather than the
          line folding into a column beside them on a phone. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 basis-56 text-sm text-fg-subtle">{words.foot}</span>
        {actions}
      </div>
    </div>
  )
}

export default ChangeRequest
