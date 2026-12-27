/**
 * The goal screen's tabs — Traks, Chat, Pull request while one stands, and Goal — the one
 * holding what is owed carrying the `· 1`. Which is current is the screen's; `GoalScreen`
 * says how it opens.
 *
 * **On a phone the four draw no icons**, so *Pull request · 1* fits its quarter of 375px.
 */

import { GitPullRequest, ListTree, MessageSquare, Target, type LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import Tab from "../../components/Tab"
import TabBar from "../../components/TabBar"
import type { GoalTabName } from "./pull"

const TABS: readonly {
  readonly name: GoalTabName
  readonly label: string
  readonly icon: LucideIcon
}[] = [
  { name: "traks", label: "Traks", icon: ListTree },
  { name: "chat", label: "Chat", icon: MessageSquare },
  { name: "pull", label: "Pull request", icon: GitPullRequest },
  { name: "goal", label: "Goal", icon: Target },
]

const GoalTabBar = ({
  tab,
  owed,
  pull,
  phone,
  onPick,
}: {
  readonly tab: GoalTabName
  /** The tab holding what the person owes — `owedTab`. */
  readonly owed: GoalTabName | undefined
  /** The goal's pull request stands, so it has its tab. */
  readonly pull: boolean
  readonly phone: boolean
  readonly onPick: (tab: GoalTabName) => void
}): ReactNode => (
  <div className="shrink-0">
    <TabBar label="Goal">
      {TABS.filter(({ name }) => name !== "pull" || pull).map(({ name, label, icon }) => (
        <Tab
          key={name}
          label={owed === name ? `${label} · 1` : label}
          icon={phone && pull ? undefined : icon}
          current={tab === name}
          grow
          onClick={() => onPick(name)}
        />
      ))}
    </TabBar>
  </div>
)

export default GoalTabBar
