/**
 * The composer's turns and endings, attributed to the compose entry each one ran for.
 *
 * **By entry, never by session.** Every composer turn on a trak resumes one session —
 * answers, a chat at the plan gate, a reconsult, a rework — so the session cannot say
 * which compose entry a turn served, and grouping by it hung a re-compose's proposal and
 * presses under the trak's first composer row. The engine says it twice instead: each
 * `ComposerReturned` names its `entry`, and `PlanDto.composing` names the entry of the turn
 * no return has answered yet — the one running, and one that failed with nothing since.
 * Everything here places a turn or an ending against those two.
 *
 * **A compose turn's transcript lines carry its entry's plan position**, the stamp a step's
 * lines carry, so a turn stamped with a number is placed by it outright. A turn stamped
 * `"composer"` is from a log written before that, and is placed by the ending it met.
 *
 * **A log written before `entry` was recorded ran one session per compose entry**, so a
 * return there is placed by the rule that held then: the k-th session to land an entry is
 * the k-th compose entry's.
 */

import type { EventDto, PlanDto } from "../../../api/types"
import type { Turn } from "../turns/turns"
import { landedEntry } from "./planView"

/** What the composer did for one compose entry. */
export interface ComposeRun {
  /** Its turns, in transcript order. */
  readonly turns: readonly Turn[]
  /** The log indexes of the events that ended those turns, in log order — what `filed.ts` pairs with them. */
  readonly ends: readonly number[]
  /** Whether a return landed the entry: a plan, or the answer that the work is done. */
  readonly landed: boolean
}

/** Whether an event is about the composer's own planning turn: a return, or one naming no step. */
const ofComposer = (e: EventDto): boolean => {
  if (e._tag === "ComposerReturned") return true
  if (
    e._tag === "TurnFailed" ||
    e._tag === "Restarted" ||
    e._tag === "StopRequested" ||
    e._tag === "Stopped" ||
    e._tag === "Abandoned" ||
    e._tag === "SetupFailed" ||
    e._tag === "SeedFailed"
  )
    return e.step === undefined
  return false
}

/**
 * Whether one of the composer's events ended a turn — `turnEndings` counts it only where
 * it carries the session of the turn it ended.
 */
const endsTurn = (e: EventDto | undefined): boolean =>
  e !== undefined &&
  (e._tag === "ComposerReturned" || ("sessionId" in e && e.sessionId !== undefined))

/**
 * Which compose entry each of the composer's events ran for, as a plan position, by the
 * event's index in the log.
 *
 * A return names its own. Anything else — a failure, a restart, a stop — answers for the
 * ask the next return answers, because a failed composer turn is retried or recomposed
 * for the same entry; with no return after it, it is the turn `composing` names.
 */
export const composerEntries = (
  log: readonly EventDto[],
  plan: PlanDto | undefined,
): ReadonlyMap<number, number> => {
  const composes = (plan?.steps ?? []).flatMap((s, i) => (s.type === "compose" ? [i] : []))
  const now = composingNow(plan)
  const of = new Map<number, number>()
  /** Sessions that have landed an entry, in order — the rule for a log with no `entry`. */
  const landed: string[] = []
  for (const [i, e] of log.entries()) {
    if (e._tag !== "ComposerReturned") continue
    if (e.entry !== undefined) {
      of.set(i, e.entry)
      continue
    }
    let k = landed.indexOf(e.sessionId)
    if (k < 0 && landedEntry(e.output)) k = landed.push(e.sessionId) - 1
    of.set(i, composes[k < 0 ? landed.length : k] ?? now)
  }
  let next = now
  for (let i = log.length - 1; i >= 0; i -= 1) {
    const e = log[i]
    if (e === undefined || !ofComposer(e)) continue
    const named = of.get(i)
    if (named === undefined) of.set(i, next)
    else next = named
  }
  return of
}

/** The entry of the composer turn no return has answered: the wire's, or the last compose. */
const composingNow = (plan: PlanDto | undefined): number =>
  plan?.composing ??
  Math.max(
    (plan?.steps ?? []).findLastIndex((s) => s.type === "compose"),
    0,
  )

/**
 * The ending that closed a turn, by log index, or `undefined` for one still running.
 *
 * Composer turns never overlap — one permit covers them all — so a turn's ending is the
 * first composer ending stamped at or after its last line. A transcript written before
 * lines were stamped ran one session per entry, and there the session finds it.
 */
const endingOf = (
  turn: Turn,
  log: readonly EventDto[],
  endings: readonly number[],
): number | undefined => {
  const last = turn.entries.findLast((x) => x.at !== undefined)?.at
  if (last !== undefined)
    return endings.find((i) => {
      const at = log[i]?.at
      return at !== undefined && at >= last
    })
  const session = turn.session
  if (session === undefined) return undefined
  return endings.find((i) => {
    const e = log[i]
    return e !== undefined && "sessionId" in e && e.sessionId === session
  })
}

/**
 * The composer's planning turns as runs, by the plan position of the compose entry each
 * ran for. `turns` is the transcript's turns but the conversation turns, which plan nothing
 * and belong to no entry; a step's are passed over. `entries` is `composerEntries` of the same log and plan.
 */
export const composeRuns = (
  turns: readonly Turn[],
  log: readonly EventDto[],
  plan: PlanDto | undefined,
  entries: ReadonlyMap<number, number>,
): ReadonlyMap<number, ComposeRun> => {
  const now = composingNow(plan)
  const runs = new Map<number, { turns: Turn[]; ends: number[]; landed: boolean }>()
  const runAt = (at: number): { turns: Turn[]; ends: number[]; landed: boolean } => {
    const found = runs.get(at)
    if (found !== undefined) return found
    const made = { turns: [], ends: [], landed: false }
    runs.set(at, made)
    return made
  }
  const endings = [...entries.keys()].filter((i) => endsTurn(log[i])).toSorted((a, b) => a - b)
  for (const i of endings) {
    const run = runAt(entries.get(i) ?? now)
    run.ends.push(i)
    const e = log[i]
    if (e?._tag === "ComposerReturned" && landedEntry(e.output)) run.landed = true
  }
  for (const turn of turns) {
    if (typeof turn.at === "number") {
      if (composesAt(plan, turn.at)) runAt(turn.at).turns.push(turn)
      continue
    }
    if (turn.at !== "composer") continue
    const end = endingOf(turn, log, endings)
    runAt(end === undefined ? now : (entries.get(end) ?? now)).turns.push(turn)
  }
  return runs
}

/**
 * Whether a turn stamped `at` is the composer's: the plan holds a compose entry there, or
 * no entry yet — a first plan, or a landing that will write the entry past the plan's end.
 * Any other entry there is a step, whose own row draws the turn.
 */
const composesAt = (plan: PlanDto | undefined, at: number): boolean => {
  const entry = plan?.steps[at]
  return entry === undefined || entry.type === "compose"
}
