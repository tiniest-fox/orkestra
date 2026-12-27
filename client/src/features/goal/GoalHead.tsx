/**
 * The goal's head: `components/ScreenHeader` with the goal's title over its id, and its
 * `⋯` holding Pause or Resume and Drop. **The actions row is the people in it** —
 * `ShareControl`'s faces, and the owner's Share on a desk; on a phone Share… leads the `⋯`.
 * An engine serving one person draws no actions row at all.
 *
 * **Pause, Resume and Drop are a driver's**, as the engine's level gate has them, so a
 * viewer below `drive` gets no `⋯`.
 *
 * **A sub-goal's meta row leads with `↰ <parent title>`**, a link to the parent, before its
 * id, so the way up is the first thing on the line.
 *
 * **No state chip, no line and no settings.** What the goal is doing is the tabs' to say,
 * and its line, its settings and the trak that opened it are the Goal tab's —
 * `GoalTab`.
 *
 * **Pause is offered wherever something can move without a person**: at a question or a
 * request for work by hand, where traks may still run, but not at the plan or done gate,
 * where nothing runs until they answer, and not once the goal is at rest. Resume is offered
 * wherever the goal is paused.
 *
 * **Drop is offered wherever the goal is not at rest**, wider than Pause: a goal waiting
 * at a gate is the one a person most often changes their mind about. It folds the goal to
 * its rest row on the traks list, whose Dismiss is a second press.
 */

import { Link } from "@tanstack/react-router"
import { CornerLeftUp } from "lucide-react"
import type { ReactNode } from "react"
import type { GoalDto, TrakAccessDto } from "../../api/types"
import ScreenHeader from "../../components/ScreenHeader"
import ShareControl, { sharesHere } from "../../components/ShareControl"
import type { ShareActs } from "../../components/SharePanel"
import { goalAtRest, goalTitle, openTraks } from "../../format/goal"
import { sharingDrawn } from "../../format/sharing"
import GoalMenu from "./GoalMenu"
import type { GoalDrop as Dropping } from "./useDropGoal"
import type { GoalPause } from "./usePauseGoal"

/** Who is in the goal, and whether the page has its list open — the page's state. */
export interface GoalShare {
  readonly access: TrakAccessDto | undefined
  readonly open: boolean
  readonly onOpen: () => void
  readonly onClose: () => void
  readonly acts: ShareActs
}

const pausable = (goal: GoalDto): boolean => {
  if (goalAtRest(goal) || goal.paused) return false
  return !(
    goal.state._tag === "AtGate" &&
    goal.state.gate !== "escalation" &&
    goal.state.gate !== "action" &&
    goal.state.gate !== "owner"
  )
}

/** `true` offers Pause, `false` Resume, `undefined` neither. */
const pausing = (goal: GoalDto): boolean | undefined => {
  if (goal.paused && !goalAtRest(goal)) return false
  return pausable(goal) ? true : undefined
}

const GoalHead = ({
  goal,
  phone,
  pause,
  drop,
  onDrop,
  drives,
  share,
}: {
  readonly goal: GoalDto
  readonly phone: boolean
  readonly pause: GoalPause
  readonly drop: Dropping
  /** Asks the screen's sheet to show, which a phone's Drop does — `GoalMenu`. */
  readonly onDrop: (asking: true) => void
  /** Pause, Resume and Drop are the viewer's — `drive` and up. */
  readonly drives: boolean
  readonly share: GoalShare
}): ReactNode => {
  const offered = drives ? pausing(goal) : undefined
  const open = !drives || goalAtRest(goal) ? undefined : openTraks(goal)
  const onShare =
    phone && sharingDrawn(share.access) && sharesHere(share.access) ? share.onOpen : undefined
  return (
    <ScreenHeader
      title={goalTitle(goal)}
      meta={
        goal.parent === undefined
          ? [goal.id]
          : [
              <Link
                key="parent"
                to="/goals/$id"
                params={{ id: goal.parent.id }}
                aria-label={`Parent goal: ${goal.parent.title}`}
                className="flex min-w-0 items-center gap-1 text-fg-muted underline decoration-border underline-offset-2 hover:decoration-fg-subtle"
              >
                <CornerLeftUp size={11} aria-hidden className="shrink-0" />
                <span className="truncate">{goal.parent.title}</span>
              </Link>,
              goal.id,
            ]
      }
      phone={phone}
      actions={
        sharingDrawn(share.access) ? (
          <ShareControl
            access={share.access}
            kind="goal"
            phone={phone}
            open={share.open}
            onOpen={share.onOpen}
            onClose={share.onClose}
            acts={share.acts}
          />
        ) : undefined
      }
      menu={
        offered === undefined && open === undefined && onShare === undefined ? undefined : (
          <GoalMenu
            pausing={offered}
            pause={pause}
            open={open}
            dropping={drop}
            onDrop={phone ? () => onDrop(true) : undefined}
            onShare={onShare}
          />
        )
      }
    />
  )
}

export default GoalHead
