/**
 * The goal screen's three tabs — Traks, Chat and Goal — the one holding what is owed
 * carrying the `· 1`. Which is current is the screen's; `GoalScreen` says how it opens.
 */

import { ListTree, MessageSquare, Target } from "lucide-react"
import type { ReactNode } from "react"
import Tab from "../../components/Tab"
import TabBar from "../../components/TabBar"

export type GoalTabName = "traks" | "chat" | "goal"

const GoalTabBar = ({
  tab,
  owedOnTraks,
  gate,
  onPick,
}: {
  readonly tab: GoalTabName
  /** A lost turn or an idle goal is called out on Traks. */
  readonly owedOnTraks: boolean
  /** The goal is at a gate, which is answered in Chat. */
  readonly gate: boolean
  readonly onPick: (tab: GoalTabName) => void
}): ReactNode => (
  <div className="shrink-0">
    <TabBar label="Goal">
      <Tab
        label={owedOnTraks ? "Traks · 1" : "Traks"}
        icon={ListTree}
        current={tab === "traks"}
        grow
        onClick={() => onPick("traks")}
      />
      <Tab
        label={gate ? "Chat · 1" : "Chat"}
        icon={MessageSquare}
        current={tab === "chat"}
        grow
        onClick={() => onPick("chat")}
      />
      <Tab
        label="Goal"
        icon={Target}
        current={tab === "goal"}
        grow
        onClick={() => onPick("goal")}
      />
    </TabBar>
  </div>
)

export default GoalTabBar
