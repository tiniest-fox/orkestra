/**
 * What the goal banner's ring carries inside it. The outer ring is progress whatever the
 * state; this is the mark within, which says what the goal is doing. Read off the same
 * state `goalWords` reads, so the mark and the coloured word cannot disagree — a paused
 * goal at a gate wears the eye, because the gate is what the person came for.
 *
 * **Motion means something other than a trak is at work; a still number means what it waits
 * on.** A composer turn turns the ring, as GitHub does while a pull request's checks run;
 * waiting on traks holds it still around the count the word gives — `openUnder`.
 */

import type { GoalDto } from "../../api/types"
import { goalAsk, openTraks, openUnder } from "../../format/goal"

export type RingMark =
  | "spin"
  | "eye"
  | "fail"
  | "pause"
  | "done"
  | "dropped"
  | { readonly open: number }

export const ringMark = (
  goal: Pick<GoalDto, "state" | "paused" | "traks" | "subgoals" | "pull">,
): RingMark => {
  switch (goal.state._tag) {
    case "AtGate":
      return "eye"
    case "Failed":
      return "fail"
    case "Done":
      return "done"
    case "Dropped":
      return "dropped"
    case "Composing":
      return goal.paused ? "pause" : "spin"
    case "AwaitingMerge": {
      if (goalAsk(goal) !== undefined) return "eye"
      if (goal.paused) return "pause"
      const open = openTraks(goal)
      return open === 0 ? "spin" : { open }
    }
    case "Watching":
      return goal.paused ? "pause" : { open: openUnder(goal).open }
  }
}
