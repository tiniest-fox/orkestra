/**
 * The band at the foot of the goal's Pull request tab, on a finished trak's own foot: the
 * box that writes to the composer, GitHub's reason it will not merge, and the Merge press.
 * On a phone the box is behind Ask more, which shares the one line with Merge.
 *
 * **No auto-merge switch and no Archive**, which a trak's band has: only a person merges a
 * goal's pull request, and Drop is in the head's `⋯`.
 */

import type { ReactNode } from "react"
import AskMore from "../trak-detail/finished/acts/AskMore"
import ChangeRequest from "../trak-detail/finished/acts/ChangeRequest"
import FinishedFoot from "../trak-detail/finished/acts/FinishedFoot"
import MergeSplit, { CheckingPress } from "../trak-detail/finished/acts/MergeSplit"
import PullMergeAbove from "../trak-detail/finished/acts/PullMergeAbove"
import Refused from "../trak-detail/finished/acts/Refused"
import SendPress from "../trak-detail/finished/acts/SendPress"
import type { Changes } from "../trak-detail/finished/acts/useReenter"
import type { Picked } from "../trak-detail/pull-request/picks/reentryBody"
import { standingOf } from "../trak-detail/pull-request/pullRequest"
import { PULL_BOX_WORDS } from "./pull"
import type { GoalPull } from "./useGoalPull"

const PullActs = ({
  pull,
  after,
  merges,
  changes,
  picked,
  onRemove,
  onClear,
  phone,
}: {
  readonly pull: GoalPull
  /** What the merge does to the goal — `mergeEnds`. */
  readonly after: string
  /** The viewer may merge — `drive` and up. */
  readonly merges: boolean
  /** The box, or `undefined` where the viewer may not write to the composer. */
  readonly changes: Changes | undefined
  readonly picked: readonly Picked[]
  readonly onRemove: (key: string) => void
  readonly onClear: () => void
  readonly phone: boolean
}): ReactNode => {
  const standing = standingOf(pull.forge)
  const press =
    !merges || (standing !== "open" && standing !== "unknown") ? undefined : pull.merge ===
      undefined ? (
      <CheckingPress block={phone} />
    ) : (
      <MergeSplit
        pull={pull.merge}
        merging={pull.merging}
        methodPick={pull.methodPick}
        after={after}
        block={phone}
        phone={phone}
      />
    )
  if (press === undefined && changes === undefined) return null
  return (
    <FinishedFoot>
      <div className="flex flex-col gap-3">
        {!phone && changes !== undefined && (
          <>
            <ChangeRequest
              words={PULL_BOX_WORDS}
              changes={changes}
              picked={picked}
              onRemove={onRemove}
              actions={
                <SendPress
                  words={PULL_BOX_WORDS}
                  changes={changes}
                  picked={picked}
                  onClear={onClear}
                />
              }
            />
            <Refused said={changes.said} files={[]} />
          </>
        )}
        {press !== undefined && (
          <PullMergeAbove
            said={pull.merging.said}
            pull={pull.merge}
            merging={pull.merging}
            methodPick={pull.methodPick}
            autoMerge={undefined}
          />
        )}
        {phone ? (
          <div className="flex items-center gap-2">
            {changes !== undefined && (
              <span className="flex min-w-0 flex-1">
                <AskMore
                  words={PULL_BOX_WORDS}
                  changes={changes}
                  picked={picked}
                  onRemove={onRemove}
                />
              </span>
            )}
            {press !== undefined && <span className="flex min-w-0 flex-1">{press}</span>}
          </div>
        ) : (
          press !== undefined && <div className="flex justify-end">{press}</div>
        )}
      </div>
    </FinishedFoot>
  )
}

export default PullActs
