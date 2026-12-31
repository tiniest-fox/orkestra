/**
 * The goal's pull request was closed on GitHub without merging: what happened, where the
 * work is, and the person's three ways on.
 *
 * **Open it again** spends nothing: Confirm's own rules, and the same pull request where
 * GitHub allows it. **Message the composer** opens Chat, where a message puts the goal back
 * to ordinary work until the next Confirm. **Drop the goal** asks first — here at a desk, and
 * in the screen's sheet on a phone, for `DropQuestion`'s reason.
 *
 * **On a phone the number's link is padded out to the 44px floor** without moving the
 * sentence: inline padding adds no height to the line, and the margin takes the width back.
 * `relative` keeps the line under it from covering the padding.
 */

import { GitPullRequestClosed, MessageSquare, RotateCcw, Trash2 } from "lucide-react"
import type { ReactNode } from "react"
import { useState } from "react"
import type { GoalDto } from "../../api/types"
import Button from "../../components/Button"
import GitHubRefusal from "../../components/GitHubRefusal"
import { openTraks } from "../../format/goal"
import DropQuestion from "./DropQuestion"
import type { GoalLevel } from "./levelView"
import type { GoalAct } from "./useGoalAct"
import type { GoalDrop } from "./useDropGoal"

const Refused = ({ act }: { readonly act: GoalAct }): ReactNode =>
  act.github === undefined && act.said === undefined ? undefined : (
    <div role="alert" className="text-sm text-tone-bad">
      {act.github === undefined ? (
        act.said
      ) : (
        <GitHubRefusal words={act.github} head={act.github.head} />
      )}
    </div>
  )

const PullClosedCard = ({
  goal,
  pull,
  act,
  drop,
  onChat,
  onDrop,
  level,
  phone,
}: {
  readonly goal: GoalDto
  readonly pull: NonNullable<GoalDto["pull"]>
  readonly act: GoalAct
  readonly drop: GoalDrop
  readonly onChat: () => void
  readonly onDrop: () => void
  readonly level: GoalLevel
  readonly phone: boolean
}): ReactNode => {
  const [dropping, setDropping] = useState(false)
  return (
    <section
      aria-label="The pull request was closed without merging"
      className="flex flex-col gap-3 rounded-surface border border-border bg-surface p-3 sm:p-4"
    >
      <span className="font-mono text-2xs uppercase tracking-wider text-tone-waiting">
        Closed, not merged
      </span>
      <div className="flex flex-col gap-1.5">
        <h2 className="flex items-center gap-2 text-lg leading-6 text-fg">
          <GitPullRequestClosed size={16} aria-hidden className="shrink-0 text-tone-waiting" />
          <span className="min-w-0">
            <a
              href={pull.url}
              target="_blank"
              rel="noreferrer"
              className="relative underline decoration-border underline-offset-2 max-sm:-mx-3.5 max-sm:px-3.5 max-sm:py-3.5"
            >
              {pull.read === undefined ? "The pull request" : `#${String(pull.read.number)}`}
            </a>{" "}
            was closed without merging.
          </span>
        </h2>
        <p className="text-base text-fg-muted">
          The goal is not done. Its work is still on{" "}
          <span className="break-all font-mono text-sm">{goal.branch}</span>.
        </p>
      </div>
      {dropping ? (
        <div className="border-t border-border">
          <DropQuestion
            open={openTraks(goal)}
            dropping={drop}
            sheet={false}
            onCancel={() => setDropping(false)}
          />
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-1">
          {goal.offers.includes("Reopen") && (
            <Button
              icon={RotateCcw}
              block={phone}
              busy={act.isPending}
              disabled={act.disabled}
              onClick={() => act.act({ _tag: "Reopen" })}
            >
              Open it again
            </Button>
          )}
          {goal.offers.includes("Chat") && (
            <Button variant="quiet" icon={MessageSquare} block={phone} onClick={onChat}>
              Message the composer
            </Button>
          )}
          {level.drives && (
            <Button
              variant="ghost"
              icon={Trash2}
              block={phone}
              onClick={() => {
                if (phone) onDrop()
                else setDropping(true)
              }}
            >
              Drop the goal
            </Button>
          )}
        </div>
      )}
      <Refused act={act} />
      {level.drivers !== undefined && (
        <p className="text-sm text-fg-muted">{`A driver decides this — ${level.drivers}.`}</p>
      )}
    </section>
  )
}

export default PullClosedCard
