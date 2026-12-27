/**
 * The box above the press row, open whenever the trak at rest takes more work: what has
 * been ticked, the sentence to send with it, where it goes, and — at its foot — the send and
 * the way out, which `FinishedActs` hands in as `actions`. It sits inside the pinned band so
 * the send is on screen whenever the box is. **A desk's only**: on a phone the same words
 * open in a sheet from Ask more — `AskMore`.
 *
 * **It goes to the Orchestrator**, and the copy says so —
 * somebody who reads the box as a note to themselves will write one and it will become a
 * plan. A goal's box goes to its composer instead, so the words are the caller's.
 *
 * **One request carries all of it.** Ticking three things and writing one sentence sends a
 * single re-entry, not four, and `reentryBody` is where it becomes one string — composed by
 * the send `FinishedActs` hands in, off the same list and sentence drawn here.
 *
 * What has been picked shows as named lines here, each with its own remove — `PickedLines`.
 *
 * `components/Field` rather than a `textarea`: it is the one control you type into here, it
 * grows with what is in it, and the chat bar already uses it.
 */

import type { ReactNode } from "react"
import Field from "../../../../components/Field"
import type { BoxWords } from "../finished"
import PickedLines from "./PickedLines"
import type { Picked } from "../../pull-request/picks/reentryBody"
import type { Changes } from "./useReenter"

/** The field's id, which its label names. */
const FIELD = "reentry"

const ChangeRequest = ({
  words,
  changes,
  picked,
  onRemove,
  actions,
}: {
  /** Who the box says it goes to — the trak's `REENTRY_WORDS`, or a goal's. */
  readonly words: BoxWords
  readonly changes: Changes
  /** What was ticked on the pull-request half. Empty on a trak that has no pull request. */
  readonly picked: readonly Picked[]
  readonly onRemove: (key: string) => void
  /** The send and the way out, drawn at the foot beside where it goes. */
  readonly actions: ReactNode
}): ReactNode => {
  const field = FIELD

  return (
    <div className="flex flex-col gap-2 rounded-surface border border-border bg-surface p-3">
      <label className="text-sm font-medium text-fg" htmlFor={field}>
        {words.label}
      </label>
      {/* Two lines, then it scrolls in place: the box is in the pinned band, and a list
          that grew with every tick covered the card being ticked. */}
      {picked.length > 0 && (
        <div className="flex max-h-14 flex-col gap-2 overflow-y-auto">
          <PickedLines picked={picked} disabled={changes.disabled} onRemove={onRemove} />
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
          line folding into a column beside them in a narrow drawer. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 basis-56 text-sm text-fg-subtle">{words.foot}</span>
        {actions}
      </div>
    </div>
  )
}

export default ChangeRequest
