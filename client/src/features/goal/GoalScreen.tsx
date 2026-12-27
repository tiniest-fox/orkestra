/**
 * One goal, in the drawer over the traks list: its head, then its tabs — Traks, with a
 * lost turn or an idle goal on top, Chat, the composer's session and every gate's card,
 * Pull request while the goal awaits its merge, and Goal, what the goal is and its settings —
 * and the chat bar under Chat.
 *
 * **Chat opens first at a gate, paused or not, since its card is the one place the gate
 * is answered. Away from a gate, Traks opens first when something is owed there, the goal
 * is paused or it is at rest; Chat otherwise.** While its pull request stands the goal opens
 * on that, paused or not, in place of every case but a gate the composer opened and a lost
 * turn. The tab holding what is owed carries the `· 1` (`owedTab`). Goal never opens first:
 * it is where a reader goes to read or change the settings, not where anything is owed. A
 * press on a tab is the reader's choice and stands until they leave the goal.
 *
 * **What the viewer's level withholds is read off the access answer** (`goalLevel`): the
 * offers arrive narrowed by the page, and a watcher's Chat tab ends on `WatchBand` where
 * the bar would be. The share sheet a phone opens from the head is drawn last, as the drop
 * question is.
 *
 * A view: everything arrives as props, and the rows under it read `GoalRows`.
 */

import { Target } from "lucide-react"
import type { ReactNode } from "react"
import { useState } from "react"
import type { GoalDetailDto } from "../../api/types"
import Drawer from "../../components/Drawer"
import { goalAtRest, openTraks } from "../../format/goal"
import { ownerOf } from "../../format/sharing"
import ShareSheet from "../../components/ShareSheet"
import DropQuestion from "./DropQuestion"
import { closedForOwner } from "./gate/gate"
import GoalChatBar from "./GoalChatBar"
import GoalHead, { type GoalShare } from "./GoalHead"
import GoalPane from "./GoalPane"
import GoalTabBar from "./GoalTabBar"
import { GoalRows, type GoalRowsValue } from "./GoalTrakRow"
import { goalLevel, type GoalLevel } from "./levelView"
import { type GoalTabName, owedTab } from "./pull"
import WatchBand from "./WatchBand"
import type { GoalAct } from "./useGoalAct"
import type { GoalPull } from "./useGoalPull"
import type { GoalSettingsChange } from "./useGoalSettings"
import type { GoalDrop } from "./useDropGoal"
import type { GoalPause } from "./usePauseGoal"
import type { Stopping } from "../trak-detail/useStop"

/**
 * The foot: at rest, that nothing moves the goal again, on every tab. Otherwise, on Chat,
 * the chat bar — or a watcher's band in its place.
 */
const footOf = (
  detail: GoalDetailDto,
  onChat: boolean,
  level: GoalLevel,
  presses: { readonly act: GoalAct; readonly stopping: Stopping },
): ReactNode => {
  const { goal } = detail
  if (goalAtRest(goal))
    return (
      <footer className="flex shrink-0 items-center gap-2 border-t border-border bg-surface px-4 pt-3 pb-foot text-sm text-fg-subtle">
        <Target size={13} aria-hidden className="shrink-0" />
        <span className="min-w-0 flex-1">
          {goal.state._tag === "Done"
            ? "The goal is done. Nothing moves it again."
            : "The goal was dropped. Nothing moves it again."}
        </span>
      </footer>
    )
  if (!onChat) return undefined
  if (level.watching !== undefined) return <WatchBand owner={level.watching.owner} />
  return (
    <GoalChatBar
      goal={goal}
      closed={closedForOwner(detail)}
      act={presses.act}
      stopping={presses.stopping}
      stops={level.drives}
    />
  )
}

/**
 * Where the goal opens. A gate the composer opened wins, then a lost turn or an idle goal,
 * then the pull request while one stands.
 */
const opensOn = (goal: GoalDetailDto["goal"], owed: GoalTabName | undefined): GoalTabName => {
  if (owed === "chat" || owed === "traks") return owed
  if (goal.pull !== undefined) return "pull"
  return goal.paused || goalAtRest(goal) ? "traks" : "chat"
}

const GoalScreen = ({
  detail,
  rows,
  act,
  pause,
  drop,
  settings,
  pull,
  stopping,
  now,
  share,
}: {
  readonly detail: GoalDetailDto
  readonly rows: GoalRowsValue
  readonly act: GoalAct
  readonly pause: GoalPause
  readonly drop: GoalDrop
  readonly settings: GoalSettingsChange
  readonly pull: GoalPull
  readonly stopping: Stopping
  readonly now: number
  /** Who is in the goal, and the page's open share list. */
  readonly share: GoalShare
}): ReactNode => {
  const { goal } = detail
  const level = goalLevel(share.access)
  const [picked, setPicked] = useState<GoalTabName | undefined>(undefined)
  const [dropping, setDropping] = useState(false)
  const owed = owedTab(goal)
  const rest = goalAtRest(goal)
  // A reader on the Pull request tab when it goes — merged, or back to work — is moved on.
  const tab =
    picked === undefined || (picked === "pull" && goal.pull === undefined)
      ? opensOn(goal, owed)
      : picked
  return (
    <Drawer label="Goal">
      <GoalRows value={rows}>
        <GoalHead
          goal={goal}
          phone={rows.phone}
          pause={pause}
          drop={drop}
          onDrop={setDropping}
          drives={level.drives}
          share={share}
        />
        <GoalTabBar
          tab={tab}
          owed={owed}
          pull={goal.pull !== undefined}
          phone={rows.phone}
          onPick={setPicked}
        />
        {/* Reversed on Chat, so the session opens at its newest line as a transcript does. */}
        <div
          className={`min-h-0 flex-1 overflow-y-auto bg-canvas ${tab === "chat" ? "flex flex-col-reverse" : ""}`}
        >
          <GoalPane
            tab={tab}
            detail={detail}
            act={act}
            pause={pause}
            drop={drop}
            settings={settings}
            pull={pull}
            now={now}
            level={level}
            viewer={share.access?.user}
            owner={share.access === undefined ? undefined : ownerOf(share.access)?.login}
            phone={rows.phone}
            onChat={() => setPicked("chat")}
            onDrop={() => setDropping(true)}
          />
        </div>
        {footOf(detail, tab === "chat", level, { act, stopping })}
        {/* A phone's Drop, asked from the head's `⋯` and drawn last — `DropQuestion` says why. */}
        {dropping && !rest && (
          <DropQuestion
            open={openTraks(goal)}
            dropping={drop}
            sheet
            onCancel={() => setDropping(false)}
          />
        )}
        {/* A phone's share list, asked from the head's faces or its `⋯` and drawn last. */}
        {rows.phone && share.open && share.access !== undefined && (
          <ShareSheet access={share.access} kind="goal" acts={share.acts} onClose={share.onClose} />
        )}
      </GoalRows>
    </Drawer>
  )
}

export default GoalScreen
