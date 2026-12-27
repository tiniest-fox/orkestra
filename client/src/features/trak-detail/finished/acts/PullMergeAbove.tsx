/**
 * What a band says over its forge-merge press, on a finished trak and on a goal's Pull
 * request tab alike. A goal passes no `autoMerge`: only a person merges its pull request.
 */

import type { ReactNode } from "react"
import GitHubRefusal from "../../../../components/GitHubRefusal"
import { mergeHoldsLine } from "../../../../format/mergeHolds"
import type { AutoMergeDto } from "../../../../api/types"
import { autoMergeNotice, autoMerging } from "../../autoMerge"
import type { PullMerge } from "../../pull-request/pullRequest"
import type { AutoMergeSetting } from "../../run-mode/useSetAutoMerge"
import { pullMergeWords } from "../finished"
import type { PullMerging } from "../merge/useMergePullRequest"
import type { MergeMethodPick } from "../merge/useSetMergeMethod"
import Refused from "./Refused"

/** Auto-merge as the band offers it: where it stands, and the press that turns it. */
export interface AutoMergeOffer {
  readonly value: AutoMergeDto | undefined
  readonly setting: AutoMergeSetting
}

/** GitHub's reason it will not merge — the waiting tone, its headline in weight. */
const BlockedLine = ({ pull }: { readonly pull: PullMerge | undefined }): ReactNode => {
  if (pull?.verdict?._tag !== "Blocked") return null
  const { lead, text } = mergeHoldsLine(pull.verdict.holds)
  return (
    <p className="text-sm text-tone-waiting">
      {lead !== undefined && <span className="font-medium">{`${lead} `}</span>}
      {text}
    </p>
  )
}

/**
 * What stands above the row while the forge merge is on offer, top to bottom: a refused
 * press or pick — a press GitHub refused as GitHub's own lines under its head — GitHub's
 * reason it will not merge, then auto-merge — a refused switch, where it stands, muted for
 * sends spent and the waiting tone for a stop, and the method it will merge by.
 */
const PullMergeAbove = ({
  said,
  pull,
  merging,
  methodPick,
  autoMerge,
}: {
  readonly said: string | undefined
  readonly pull: PullMerge | undefined
  readonly merging: PullMerging
  readonly methodPick: MergeMethodPick
  readonly autoMerge: AutoMergeOffer | undefined
}): ReactNode => {
  const notice = autoMergeNotice(autoMerge?.value)
  const on = autoMerging(autoMerge?.value)
  return (
    <>
      {merging.github === undefined ? (
        <Refused said={said} files={[]} />
      ) : (
        <div role="alert">
          <GitHubRefusal words={merging.github} head={merging.github.head} />
        </div>
      )}
      <Refused said={methodPick.said} files={[]} />
      <BlockedLine pull={pull} />
      {autoMerge !== undefined && <Refused said={autoMerge.setting.said} files={[]} />}
      {notice !== undefined && (
        <p className={`text-sm ${notice.waiting ? "text-tone-waiting" : "text-fg-muted"}`}>
          {notice.text}
        </p>
      )}
      {on && pull !== undefined && (
        <p className="text-sm text-fg-muted">
          {`Auto-merge will ${pullMergeWords(pull.method).verb} #${String(pull.number)} once GitHub allows it.`}
        </p>
      )}
    </>
  )
}

export default PullMergeAbove
