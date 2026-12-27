/**
 * One goal, in the drawer over the traks list: its head, then three tabs — Traks, with a
 * lost turn or an idle goal on top, Chat, the composer's session and every gate's card,
 * and Goal, what the goal is and its settings — and the chat bar under Chat.
 *
 * **Chat opens first at a gate, paused or not, since its card is the one place the gate
 * is answered. Away from a gate, Traks opens first when something is owed there, the goal
 * is paused or it is at rest; Chat otherwise.** The tab holding what is owed carries the
 * `· 1`. Goal never opens first: it is where a reader goes to read or change the settings,
 * not where anything is owed. A press on a tab is the reader's choice and stands until
 * they leave the goal.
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
import { goalAsk, goalAtRest, openTraks } from "../../format/goal"
import { ownerOf } from "../../format/sharing"
import ShareSheet from "../../components/ShareSheet"
import ChatTab from "./ChatTab"
import DropQuestion from "./DropQuestion"
import { closedForOwner } from "./gate/gate"
import GoalChatBar from "./GoalChatBar"
import GoalHead, { type GoalShare } from "./GoalHead"
import GoalTab from "./GoalTab"
import GoalTabBar, { type GoalTabName } from "./GoalTabBar"
import { GoalRows, type GoalRowsValue } from "./GoalTrakRow"
import { goalLevel, type GoalLevel } from "./levelView"
import TraksTab from "./TraksTab"
import WatchBand from "./WatchBand"
import type { GoalAct } from "./useGoalAct"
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

const GoalScreen = ({
  detail,
  rows,
  act,
  pause,
  drop,
  settings,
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
  readonly stopping: Stopping
  readonly now: number
  /** Who is in the goal, and the page's open share list. */
  readonly share: GoalShare
}): ReactNode => {
  const { goal } = detail
  const level = goalLevel(share.access)
  const [picked, setPicked] = useState<GoalTabName | undefined>(undefined)
  const [dropping, setDropping] = useState(false)
  const gate = goal.state._tag === "AtGate"
  // A gate is answered in Chat; a lost turn and an idle goal are called out on Traks.
  const owedOnTraks = !gate && goalAsk(goal) !== undefined
  const rest = goalAtRest(goal)
  const tab = picked ?? (!gate && (owedOnTraks || goal.paused || rest) ? "traks" : "chat")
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
        <GoalTabBar tab={tab} owedOnTraks={owedOnTraks} gate={gate} onPick={setPicked} />
        {/* Reversed on Chat, so the session opens at its newest line as a transcript does. */}
        <div
          className={`min-h-0 flex-1 overflow-y-auto bg-canvas ${tab === "chat" ? "flex flex-col-reverse" : ""}`}
        >
          <div className="flex w-full flex-col p-4 sm:p-6">
            {tab === "traks" ? (
              <TraksTab
                goal={goal}
                subgoals={detail.subgoals}
                act={act}
                pause={pause}
                onChat={() => setPicked("chat")}
                now={now}
                drives={level.drives}
              />
            ) : tab === "chat" ? (
              <ChatTab
                detail={detail}
                act={act}
                phone={rows.phone}
                viewer={share.access?.user}
                owner={share.access === undefined ? undefined : ownerOf(share.access)?.login}
                drivers={level.drivers}
              />
            ) : (
              <GoalTab goal={goal} phone={rows.phone} settings={settings} drives={level.drives} />
            )}
          </div>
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
