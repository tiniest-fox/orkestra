/**
 * What the goal's Pull request tab says: the sentence over the card, the box's words, what
 * a merge does to the goal, and which tab holds what the person owes.
 *
 * **The sentence and the Merge press are read off one answer**, the forge's own on this page
 * (`Forge`), as a finished trak's are. The engine's reading on the goal can be a minute
 * older, and decides only what is being done about a block.
 */

import type { GoalDetailDto, GoalDto, GoalEventDto } from "../../api/types"
import { goalNeed, pullWorked } from "../../api/goalNeed"
import { openTraks } from "../../format/goal"
import { quoted } from "../../format/mergeHolds"
import type { BoxWords } from "../trak-detail/finished/finished"
import { cardOf, pullRequestFound, standingOf } from "../trak-detail/pull-request/pullRequest"
import type { Forge } from "../trak-detail/pull-request/pullRequest"

export type GoalTabName = "traks" | "chat" | "pull" | "goal"

/**
 * The tab where what the goal needs of its person is answered: a lost turn and an idle goal
 * on Traks, the pull request on its own tab, and every gate the composer opened in Chat.
 */
export const owedTab = (goal: GoalDto): GoalTabName | undefined => {
  const need = goalNeed(goal)
  switch (need) {
    case undefined:
      return undefined
    case "failed":
    case "idle":
      return "traks"
    case "mergeable":
    case "blocked":
    case "closed":
      return "pull"
    case "file":
    case "plan":
    case "escalation":
    case "action":
    case "owner":
    case "done":
      return "chat"
  }
}

/** The box under the pull request, which goes to the goal's composer. */
export const PULL_BOX_WORDS: BoxWords = {
  label: "What next?",
  foot: "This goes to the composer, which answers or opens a trak for it.",
  send: "Send to the composer",
  placeholder: "Say what should change before this merges.",
  ask: "Ask more",
}

export interface StageWords {
  readonly lead: string
  readonly under: string
}

const ENDS = "The goal is done when this pull request merges, here or on GitHub."

/** Who is on a block the composer can fix: a trak, the composer, or nobody. */
const onIt = (goal: GoalDto): string => {
  if (pullWorked(goal))
    return "The composer opened a trak to fix it. The fix lands on this same pull request."
  if (goal.state._tag === "Composing")
    return goal.paused
      ? "The goal is paused. The composer takes this up once you resume."
      : "The composer is looking at it. The fix lands on this same pull request."
  if (goal.state._tag === "AtGate" && goal.state.gate === "owner")
    return "The composer is waiting on the goal's owner."
  if (goal.state._tag === "AtGate") return "The composer is waiting for your answer in Chat."
  if (goalNeed(goal) === "blocked")
    return "Nothing is working on it. Tell the composer what to do, or fix it on GitHub."
  return "The composer is told once Orkestra has heard this from GitHub too."
}

/** The sentence for a pull request GitHub calls open, off its verdict on a merge now. */
const openWords = (goal: GoalDto, forge: Forge, base: string): StageWords => {
  const verdict = pullRequestFound(forge.pull)?.mergeVerdict
  if (verdict?._tag === "Mergeable")
    return { lead: `The goal's work can go into ${base}.`, under: ENDS }
  if (verdict?._tag !== "Blocked")
    return { lead: "Waiting for GitHub to say whether this can merge.", under: ENDS }
  const causes = new Set(verdict.holds.map((hold) => hold.cause))
  if (causes.has("conflicting"))
    return { lead: `${base} has changes that conflict with this branch.`, under: onIt(goal) }
  if (causes.has("behind"))
    return { lead: `${base} has moved on, and this branch is behind it.`, under: onIt(goal) }
  if (causes.has("checks"))
    return { lead: "A check failed on this pull request.", under: onIt(goal) }
  if (causes.has("waiting"))
    return { lead: `Waiting for the checks before the work goes into ${base}.`, under: ENDS }
  return { lead: "GitHub will not merge this yet.", under: ENDS }
}

/** What the wait is, in a sentence and the line under it. `base` is the goal's own. */
export const stageWords = (goal: GoalDto, forge: Forge, base: string): StageWords => {
  switch (standingOf(forge)) {
    case "merged":
      return {
        lead: `The goal's work is in ${base}.`,
        under: "The goal is done as soon as Orkestra has heard it from GitHub too.",
      }
    case "closed":
      return {
        lead: "The pull request was closed without merging.",
        under: "Once Orkestra has heard it from GitHub too, you decide what happens to it.",
      }
    case "none":
      return {
        lead: "GitHub has not answered about this pull request.",
        under: "Orkestra keeps asking. The goal is done when the pull request merges.",
      }
    case "unknown":
    case "open":
      return openWords(goal, forge, base)
  }
}

/** Whether there is a card to draw, rather than the link alone. */
export const pullDrawn = (forge: Forge): boolean => cardOf(forge) !== "none"

/**
 * What a merge does to the goal, for the press's confirmation: it ends it, and the work of a
 * trak still open does not go with it.
 */
export const mergeEnds = (goal: Pick<GoalDto, "traks">): string => {
  const open = goal.traks.filter((t) => t.status === "live").map((t) => t.title)
  const ends = "The goal is then done, and its checkout is removed."
  if (open.length === 0) return ends
  return open.length === 1
    ? `${ends} ${quoted(open)} still runs, and its work will miss this merge.`
    : `${ends} ${String(openTraks(goal))} traks still run, and their work will miss this merge: ${quoted(open)}.`
}

/** The number a pull request's address ends in, where it ends in one. */
const numberIn = (url: string): string | undefined => /\/(\d+)$/.exec(url)?.[1]

const newestOf = <T extends GoalEventDto["_tag"]>(
  log: readonly GoalEventDto[],
  tag: T,
): Extract<GoalEventDto, { readonly _tag: T }> | undefined =>
  log.findLast((e): e is Extract<GoalEventDto, { readonly _tag: T }> => e._tag === tag)

/** How a merge ended the goal — `#214 merged into main` — or `undefined` where none did. */
export const mergedAs = (log: readonly GoalEventDto[]): string | undefined => {
  const merged = newestOf(log, "GoalPullMerged")
  if (merged === undefined) return undefined
  const number = numberIn(merged.url)
  const what = number === undefined ? "its pull request" : `#${number}`
  const into = newestOf(log, "GoalPullOpened")?.base
  return into === undefined ? `${what} merged` : `${what} merged into ${into}`
}

/**
 * The branch the goal's pull request goes into: the one it was opened into, or before Confirm
 * the default branch the engine names. `undefined` where neither has been said.
 */
export const pullBase = ({ goal, log, base }: GoalDetailDto): string | undefined =>
  goal.pull?.base ?? base ?? newestOf(log, "GoalPullOpened")?.base
