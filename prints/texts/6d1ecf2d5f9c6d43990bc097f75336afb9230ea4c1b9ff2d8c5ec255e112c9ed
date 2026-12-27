/**
 * What a goal is doing, in words and an ink — the coloured word on the traks list's banner
 * and the chip on the goal's own head, so the two cannot disagree.
 *
 * **Paused wins over every state but a gate, a failed turn and a merge awaited.** A paused
 * goal at one of those is still the person's to answer, and that is what they came for;
 * anywhere else the pause is the whole of what is true about it.
 *
 * **A composer turn wins over open traks**, owed or executing alike: a trak's landing
 * wakes the composer while its siblings are still open, and the turn is what is moving.
 * Waiting on traks names them and counts the open ones, a trak parked at a gate included.
 * With no trak open, waiting on sub-goals names and counts those.
 *
 * **Watching with nothing open is idle, and idle is owed.** No trak or sub-goal is live and
 * no turn is coming, so nothing moves the goal until the person does — most often because the
 * composer's last message asked for something without opening a gate. It reads in the
 * waiting ink and carries an ask, so it is not mistaken for traks at work.
 */

import { goalNeed } from "../api/goalNeed"
import type { GoalDto } from "../api/types"
import { toneInk, toneSolid, type Tone } from "./tone"

/**
 * One of the five tones, or `composer` — a composer turn, drawn in `source-machine` cyan
 * so it reads apart from the traks' working blue. **Not a sixth tone**: who is acting is
 * the source axis, and `styles.css` says why the two families stay apart.
 */
export type GoalInk = Tone | "composer"

/** The ink as a foreground, and as a solid fill for the banner's rail. Whole class names. */
export const goalInk: Record<GoalInk, string> = { ...toneInk, composer: "text-source-machine" }
export const goalSolid: Record<GoalInk, string> = { ...toneSolid, composer: "bg-source-machine" }

export interface GoalWords {
  readonly label: string
  readonly ink: GoalInk
}

/** The goal's traks still open, a trak parked at a gate among them. */
export const openTraks = (goal: Pick<GoalDto, "traks">): number =>
  goal.traks.filter((t) => t.status === "live").length

/**
 * What a watching goal waits on, for its words and its ring alike: its open traks, or its
 * live sub-goals where no trak is open.
 */
export const openUnder = (
  goal: Pick<GoalDto, "traks" | "subgoals">,
): { readonly open: number; readonly noun: "trak" | "sub-goal" } => {
  const traks = openTraks(goal)
  return traks > 0
    ? { open: traks, noun: "trak" }
    : { open: goal.subgoals.filter((s) => s.status === "live").length, noun: "sub-goal" }
}

/** "2 traks running", "1 sub-goal running". */
const underRunning = (goal: Pick<GoalDto, "traks" | "subgoals">): string => {
  const { open, noun } = openUnder(goal)
  return `${String(open)} ${noun}${open === 1 ? "" : "s"} running`
}

type Need = NonNullable<ReturnType<typeof goalNeed>>
type Gate = Exclude<Need, "failed" | "idle" | "mergeable" | "blocked">

const GATE_LABEL: Record<Gate, string> = {
  file: "File to approve",
  plan: "Plan to approve",
  escalation: "Needs you",
  action: "Needs you to act",
  done: "Proposed done",
  closed: "Closed, not merged",
}

const ASK: Record<Need, string> = {
  file: "Approve the goal file",
  plan: "Approve the plan",
  escalation: "The composer is asking you",
  action: "The composer needs you to do something",
  done: "Is the goal done?",
  failed: "The composer's turn failed",
  idle: "Nothing is running. Tell the composer what next",
  closed: "The pull request was closed without merging",
  mergeable: "The pull request can merge",
  blocked: "The pull request cannot merge",
}

const PAUSED: GoalWords = { label: "Paused", ink: "neutral" }

export const goalWords = (
  goal: Pick<GoalDto, "state" | "paused" | "file" | "parent" | "traks" | "subgoals" | "pull">,
): GoalWords => {
  const { state } = goal
  switch (state._tag) {
    case "AtGate":
      return { label: GATE_LABEL[state.gate], ink: "waiting" }
    case "Composing":
      if (goal.paused) return PAUSED
      // A goal with no approved file is writing one; a sub-goal has no file to write.
      return {
        label: goal.file === undefined && goal.parent === undefined ? "Drafting" : "Composing",
        ink: "composer",
      }
    case "Watching":
      if (goal.paused) return PAUSED
      return goalNeed(goal) === "idle"
        ? { label: "Idle", ink: "waiting" }
        : { label: underRunning(goal), ink: "working" }
    case "AwaitingMerge":
      return { label: "Awaiting merge", ink: goalNeed(goal) === undefined ? "working" : "waiting" }
    case "Failed":
      return { label: "Turn failed", ink: "bad" }
    case "Done":
      return { label: "Done", ink: "good" }
    case "Dropped":
      return { label: "Dropped", ink: "neutral" }
  }
}

/**
 * What the person owes the goal right now, or `undefined` where nothing is: `goalNeed`'s
 * answer in words.
 */
export const goalAsk = (
  goal: Pick<GoalDto, "state" | "paused" | "traks" | "subgoals" | "pull">,
): string | undefined => {
  const need = goalNeed(goal)
  return need === undefined ? undefined : ASK[need]
}

/** Done or dropped: nothing moves the goal again. */
export const goalAtRest = (goal: Pick<GoalDto, "state">): boolean =>
  goal.state._tag === "Done" || goal.state._tag === "Dropped"

/** What a goal is called: its file's title, the draft's while one waits, and before either. */
export const goalTitle = (goal: Pick<GoalDto, "title">): string => goal.title ?? "New goal"

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** When something happened, as a goal at rest says it: `Tue 14:02` within the week, `3 Oct` before. */
export const pastWhen = (at: number, now: number): string => {
  const d = new Date(at)
  const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
  return now - at < 6 * 86_400_000
    ? `${WEEKDAY[d.getDay()] ?? ""} ${hhmm}`
    : `${String(d.getDate())} ${MONTH[d.getMonth()] ?? ""}`
}

/**
 * How a goal at rest ended, in one line: what the banner says under its marks and what
 * the rest card leads with. `undefined` for a goal still going.
 */
export const goalEnding = (goal: Pick<GoalDto, "state" | "done" | "traks">): string | undefined => {
  const { state } = goal
  switch (state._tag) {
    case "Done":
      return goal.done ?? "You confirmed the goal is done."
    case "Dropped": {
      const open = openTraks(goal)
      return open === 0
        ? `Dropped: ${state.reason}`
        : `Dropped: ${state.reason}. ${String(open)} of its traks still run, as your own.`
    }
    case "Composing":
    case "AtGate":
    case "Watching":
    case "AwaitingMerge":
    case "Failed":
      return undefined
  }
}
