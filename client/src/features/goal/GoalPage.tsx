/**
 * The goal route's page: the goal, the list's rows for the traks it opened, and its
 * acting hooks, handed to `GoalScreen` — the goal's offers narrowed to what the viewer's
 * level may press (`levelView`), and who is in it with its share list's open state. The four states a polled screen has are branched
 * on `data === undefined` first, as every page here does.
 *
 * **Keyed on the id**, so a press pending on one goal, its refusal sentence and a draft in
 * its chat bar never carry over to the next one the route opens.
 */

import { getRouteApi } from "@tanstack/react-router"
import { Unplug } from "lucide-react"
import type { ReactNode } from "react"
import { useState } from "react"
import Button from "../../components/Button"
import Drawer from "../../components/Drawer"
import EmptyState from "../../components/EmptyState"
import { useAccess } from "../../hooks/useAccess"
import { useAgents } from "../../hooks/useAgents"
import { useClearNotifications } from "../../hooks/useClearNotifications"
import { usePhone } from "../../hooks/usePhone"
import { useShare } from "../../hooks/useShare"
import { useTraks } from "../traks-list/useTraks"
import GoalScreen from "./GoalScreen"
import { useGoal } from "./useGoal"
import { useDropGoal } from "./useDropGoal"
import { useGoalAct } from "./useGoalAct"
import { useGoalPull } from "./useGoalPull"
import { useGoalSettings } from "./useGoalSettings"
import { usePauseGoal } from "./usePauseGoal"
import { useStopGoal } from "./useStopGoal"
import { levelView } from "./levelView"

const route = getRouteApi("/shell/goals/$id")

const Goal = ({ id }: { readonly id: string }): ReactNode => {
  const { data, isError, error, refetch } = useGoal(id)
  useClearNotifications(`goal:${id}`)
  const traks = useTraks()
  const agents = useAgents()
  const phone = usePhone()
  const act = useGoalAct(id, data?.goal.running ?? true)
  const pause = usePauseGoal(id)
  const drop = useDropGoal(id)
  const settings = useGoalSettings(id)
  const stopping = useStopGoal(id)
  const pull = useGoalPull(id, data?.goal)
  const access = useAccess({ goal: id })
  const sharing = useShare({ goal: id })
  // Here rather than in the head, since a phone draws the list as a sheet after the pane.
  const [sharingOpen, setSharingOpen] = useState(false)

  if (data === undefined)
    return (
      <Drawer label="Goal">
        {isError ? (
          <EmptyState
            tone="bad"
            icon={Unplug}
            title="Could not read this goal"
            action={<Button onClick={() => void refetch()}>Try again</Button>}
          >
            {error.message}
          </EmptyState>
        ) : (
          <EmptyState loading />
        )}
      </Drawer>
    )

  // The list's rows win, being polled with it; the goal's own rows stand in for the
  // traks the list no longer sends because they were put away.
  const summaries = new Map(
    [...data.settled, ...(traks.data?.traks ?? [])].map((t) => [t.id, t] as const),
  )
  return (
    <GoalScreen
      detail={levelView(data, access?.level)}
      rows={{ summaries, agents: agents.data ?? [], phone }}
      act={act}
      pause={pause}
      drop={drop}
      settings={settings}
      pull={pull}
      stopping={stopping}
      // oxlint-disable-next-line react/purity -- read once per render on purpose: the poll redraws it, and no compiler memoizes this render
      now={Date.now()}
      share={{
        access,
        open: sharingOpen,
        onOpen: () => setSharingOpen(true),
        onClose: () => setSharingOpen(false),
        acts: sharing,
      }}
    />
  )
}

const GoalPage = (): ReactNode => {
  const { id } = route.useParams()
  return <Goal key={id} id={id} />
}

export default GoalPage
