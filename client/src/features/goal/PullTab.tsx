/**
 * The goal's Pull request tab, from the Confirm that opens the pull request until it merges:
 * a finished trak's pane about the goal branch — a sentence, the Merging, Checks and Review
 * card with its ticks, and the pinned presses — with the traks fixing it between the two.
 * Closed without merging, it is `PullClosedCard` instead.
 *
 * **It draws the trak's own parts rather than copies**, as the Chat tab does a transcript's.
 * Where the forge has not answered there is no card, so the link alone stands in its place:
 * the goal knows the pull request's address whatever GitHub says.
 *
 * **What is ticked goes to the composer** as one message composed by `reentryBody`, and the
 * send opens Chat, where the answer comes.
 */

import type { ReactNode } from "react"
import { useState } from "react"
import type { GoalDto } from "../../api/types"
import type { Changes } from "../trak-detail/finished/acts/useReenter"
import { pickAll, removePick, togglePick } from "../trak-detail/pull-request/picks/reentryBody"
import type { Picked } from "../trak-detail/pull-request/picks/reentryBody"
import PullRequestPane from "../trak-detail/pull-request/PullRequestPane"
import ForgeLink from "../trak-detail/pull-request/reviews/ForgeLink"
import GoalTrakRow from "./GoalTrakRow"
import type { GoalLevel } from "./levelView"
import { mergeEnds, pullDrawn, stageWords, type StageWords } from "./pull"
import PullActs from "./PullActs"
import PullClosedCard from "./PullClosedCard"
import type { GoalAct } from "./useGoalAct"
import type { GoalDrop } from "./useDropGoal"
import type { GoalPull } from "./useGoalPull"

const Stage = ({ lead, under }: StageWords): ReactNode => (
  <div className="flex flex-col gap-1.5">
    <span className="font-mono text-2xs uppercase tracking-wider text-fg-subtle">
      Awaiting merge
    </span>
    <p className="text-lg leading-6 text-fg">{lead}</p>
    <p className="text-base text-fg-muted">{under}</p>
  </div>
)

/** The hook's box as the trak's box takes it, opening Chat once the composer has it. */
const changesOf = (box: GoalPull["box"], onChat: () => void): Changes => ({
  what: box.what,
  write: box.write,
  send: (body) => box.send(body, onChat),
  isPending: box.isPending,
  disabled: box.isPending,
  said: box.said,
})

const PullTab = ({
  goal,
  standing,
  pull,
  act,
  drop,
  onChat,
  onDrop,
  level,
  phone,
}: {
  readonly goal: GoalDto
  /** `goal.pull`, which the caller has checked is there. */
  readonly standing: NonNullable<GoalDto["pull"]>
  readonly pull: GoalPull
  readonly act: GoalAct
  readonly drop: GoalDrop
  readonly onChat: () => void
  /** Asks the screen's drop sheet to show, which a phone's Drop does. */
  readonly onDrop: () => void
  readonly level: GoalLevel
  readonly phone: boolean
}): ReactNode => {
  const [picked, setPicked] = useState<readonly Picked[]>([])
  if (goal.state._tag === "AtGate" && goal.state.gate === "closed")
    return (
      <div className="flex flex-col p-4">
        <PullClosedCard
          goal={goal}
          pull={standing}
          act={act}
          drop={drop}
          onChat={onChat}
          onDrop={onDrop}
          level={level}
          phone={phone}
        />
      </div>
    )

  const fixing = goal.traks.filter((t) => t.status === "live" && standing.fixing.includes(t.id))
  const writes = goal.offers.includes("Chat")
  const band = level.drives || writes
  return (
    <div className={`flex min-h-full flex-col gap-4 px-4 ${band ? "pt-4" : "py-4"}`}>
      <Stage {...stageWords(goal, pull.forge, standing.base)} />
      {fixing.length > 0 && (
        <ul
          aria-label="Fixing the pull request"
          className="flex shrink-0 flex-col overflow-hidden rounded-surface border border-border bg-surface"
        >
          {fixing.map((t) => (
            <GoalTrakRow key={t.id} trak={t} />
          ))}
        </ul>
      )}
      {pullDrawn(pull.forge) ? (
        <div className="relative flex min-w-0 shrink-0 flex-col overflow-hidden rounded-surface border border-border bg-surface">
          <PullRequestPane
            forge={pull.forge}
            picked={picked}
            onToggle={writes ? (item) => setPicked((held) => togglePick(held, item)) : undefined}
            onToggleAll={writes ? (items) => setPicked((held) => pickAll(held, items)) : undefined}
            phone={phone}
            onOpen={undefined}
          />
        </div>
      ) : (
        // The 44px floor on a phone, grown from here because a trak's surfaces share the link.
        <p className="text-sm text-fg-muted max-sm:[&>a]:-my-3.5 max-sm:[&>a]:py-3.5">
          <ForgeLink url={standing.url}>Open the pull request on GitHub</ForgeLink>
        </p>
      )}
      {band && (
        <PullActs
          pull={pull}
          after={mergeEnds(goal)}
          merges={level.drives}
          changes={writes ? changesOf(pull.box, onChat) : undefined}
          picked={picked}
          onRemove={(key) => setPicked((held) => removePick(held, key))}
          onClear={() => setPicked([])}
          phone={phone}
        />
      )}
    </div>
  )
}

export default PullTab
