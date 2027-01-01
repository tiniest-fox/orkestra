// What a trak's log says the engine still has to do for it, while nothing drives it.
//
// One reading for the actors that do the work and for the report of whether any is left:
// the forge sweep watches what `watched` answers true for, the composer's driver starts what
// `conversationOwed` does, and `Idle` and `Archive` keep an `Owed` per trak, so the report
// asks about one left alone or put away without opening its log.

import { Schema } from "effect"
import { autoMerging } from "./attention.js"
import type { Event } from "./event.js"
import {
  GoalHandOff,
  goalHandOffs,
  goalOwed,
  outcomeOf,
  outcomeSince,
  TrakOutcome,
} from "./goal.js"
import {
  archived,
  atRest,
  mergesPastWait,
  owesConversation,
  type Trak,
  waitingAt,
  waitsOnPerson,
} from "./trak.js"

/**
 * Whether the forge sweep may archive this trak: a goal's, or one merging itself, at
 * `Finished`, resting on no wait. Asked again under the permit before anything is
 * appended, since a person may have pressed anything while the forge answered.
 * **Never a child**: it lands only by merging into its parent, so a pull request of its
 * own that merged on the forge is not its landing and archiving it would drop its work.
 */
export const archivable = (trak: Trak): boolean =>
  trak.parent === undefined &&
  (trak.goal !== undefined || autoMerging(trak)) &&
  trak.state._tag === "Finished" &&
  waitingAt(trak) === undefined

/**
 * Whether the engine may still merge this trak on its own: at `Finished`, merging itself,
 * and resting on nothing the merge does not answer. What a merge, a send or a stop is
 * re-read against. **Never a child**: it has no pull request, and its auto-merge runs in
 * its own drive — see `childMerging`.
 */
export const stillMerging = (trak: Trak): boolean =>
  trak.parent === undefined &&
  autoMerging(trak) &&
  trak.state._tag === "Finished" &&
  mergesPastWait(trak)

/** Whether the forge sweep watches this trak: one it may archive, or one it may still merge. */
export const watched = (trak: Trak): boolean => archivable(trak) || stillMerging(trak)

/** Whether the trak's composer is owed a conversation turn the engine starts by itself at boot. */
export const conversationOwed = (trak: Trak): boolean =>
  !atRest(trak.state) && owesConversation(trak)

/**
 * What one trak's log leaves for the engine. A schema because a put-away trak's is saved in
 * its `TrakSummary`: a field added here needs a new `SUMMARY_FORMAT`.
 */
export const Owed = Schema.Struct({
  /**
   * In the middle of its work: neither at rest, nor waiting on a person, nor put away. What
   * tells a detached turn waiting to be rejoined from one a failed trak's Resume picks up.
   */
  underway: Schema.Boolean,
  /** `watched`, by the forge sweep. */
  watched: Schema.Boolean,
  /** `conversationOwed`. */
  conversation: Schema.Boolean,
  /** Its finish proposed a goal nothing has started — `goalOwed`. */
  proposal: Schema.Boolean,
  /** What it stands at to its goal, which `outcomeUnfiled` compares with the goal's log. */
  outcome: TrakOutcome,
  /** The hand-offs that went to its goal, which `handOffsUnfiled` compares. */
  handOffs: Schema.Array(GoalHandOff),
})
export type Owed = Schema.Schema.Type<typeof Owed>

const owedWith = (trak: Trak, outcome: TrakOutcome): Owed => ({
  underway: !atRest(trak.state) && !waitsOnPerson(trak.state) && !archived(trak.state),
  watched: watched(trak),
  conversation: conversationOwed(trak),
  proposal: goalOwed(trak).length > 0,
  outcome,
  handOffs: trak.goal === undefined ? [] : goalHandOffs(trak),
})

/** What the trak is owed, from its whole log. */
export const owedOf = (trak: Trak, history: readonly Event[]): Owed =>
  // The second replay is for the line of the outcome, which only a goal compares.
  owedWith(
    trak,
    trak.goal === undefined
      ? { outcome: undefined, since: undefined }
      : outcomeSince(trak.id, history),
  )

/**
 * What a put-away trak is owed, from the trak alone. The line of its outcome is unknown and
 * not needed: a goal that has filed an ending no longer counts the trak as live.
 */
export const owedPutAway = (trak: Trak): Owed =>
  owedWith(trak, { outcome: outcomeOf(trak.state, true), since: undefined })
