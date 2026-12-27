/**
 * What is under the goal's tabs: the current tab's own view, handed what it reads. Which tab
 * is current is `GoalScreen`'s. The Pull request tab pays its own padding, since its presses
 * are pinned to the pane's edges.
 */

import type { ReactNode } from "react"
import type { GoalDetailDto } from "../../api/types"
import ChatTab from "./ChatTab"
import GoalTab from "./GoalTab"
import type { GoalLevel } from "./levelView"
import { type GoalTabName, mergedAs } from "./pull"
import PullTab from "./PullTab"
import TraksTab from "./TraksTab"
import type { GoalAct } from "./useGoalAct"
import type { GoalPull } from "./useGoalPull"
import type { GoalSettingsChange } from "./useGoalSettings"
import type { GoalDrop } from "./useDropGoal"
import type { GoalPause } from "./usePauseGoal"

const GoalPane = ({
  tab,
  detail,
  act,
  pause,
  drop,
  settings,
  pull,
  now,
  level,
  viewer,
  owner,
  phone,
  onChat,
  onDrop,
}: {
  readonly tab: GoalTabName
  readonly detail: GoalDetailDto
  readonly act: GoalAct
  readonly pause: GoalPause
  readonly drop: GoalDrop
  readonly settings: GoalSettingsChange
  readonly pull: GoalPull
  readonly now: number
  readonly level: GoalLevel
  /** The viewer's host user id — `TrakAccessDto.user`. */
  readonly viewer: string | undefined
  /** The goal's owner by login, whom a server request waits on. */
  readonly owner: string | undefined
  readonly phone: boolean
  readonly onChat: () => void
  /** Asks the screen's drop sheet to show. */
  readonly onDrop: () => void
}): ReactNode => {
  const { goal } = detail
  if (tab === "pull")
    return goal.pull === undefined ? null : (
      <PullTab
        goal={goal}
        standing={goal.pull}
        pull={pull}
        act={act}
        drop={drop}
        onChat={onChat}
        onDrop={onDrop}
        level={level}
        phone={phone}
      />
    )
  return (
    <div className="flex w-full flex-col p-4 sm:p-6">
      {tab === "traks" ? (
        <TraksTab
          goal={goal}
          merged={mergedAs(detail.log)}
          subgoals={detail.subgoals}
          act={act}
          pause={pause}
          onChat={onChat}
          now={now}
          drives={level.drives}
        />
      ) : tab === "chat" ? (
        <ChatTab
          detail={detail}
          act={act}
          phone={phone}
          viewer={viewer}
          owner={owner}
          drivers={level.drivers}
        />
      ) : (
        <GoalTab goal={goal} phone={phone} settings={settings} drives={level.drives} />
      )}
    </div>
  )
}

export default GoalPane
