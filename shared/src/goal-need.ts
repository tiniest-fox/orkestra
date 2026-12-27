// What a goal needs a person for, if anything. One copy, here, where the engine and the
// client both reach it: the engine records when a need began (`GoalDto.waitingSince`) and the
// client says what it is (`goalAsk`), so a second copy of the rule could give a goal a time
// and no ask, or an ask and no time.

/** What GitHub last said of a goal's pull request, as far as the rule reads it. */
interface PullStanding {
  readonly merging: "conflicting" | "behind" | "blocked" | "clean"
  readonly checks: "passed" | "failed" | "running" | "pending" | "unknown" | "none"
  readonly isDraft: boolean
  readonly held?: true | undefined
  readonly settled?: true | undefined
}

/**
 * The fields the rule reads, which the engine's own goal and the wire's `GoalDto` both have.
 * `Gate` is each side's own list: the wire names the engine's `server` gate `owner`.
 */
interface GoalStanding<Gate extends string> {
  readonly state:
    | { readonly _tag: "AtGate"; readonly gate: Gate }
    | { readonly _tag: "Composing" | "Watching" | "AwaitingMerge" | "Failed" | "Done" | "Dropped" }
  readonly paused: boolean
  readonly traks: readonly {
    readonly id: string
    readonly status: "live" | "landed" | "dropped"
  }[]
  readonly subgoals: readonly { readonly status: "live" | "done" | "dropped" }[]
  readonly pull?:
    | {
        readonly read?: PullStanding | undefined
        readonly stale?: boolean | undefined
        readonly fixing: readonly string[]
      }
    | undefined
}

/**
 * Whether green checks have held. A commit just pushed reads green until its checks register,
 * so green counts only once `settled`; a rule on the default branch reads `blocked` until then.
 */
export const pullGreen = ({ checks, settled }: PullStanding): boolean =>
  settled === true && (checks === "passed" || checks === "none")

/**
 * Whether GitHub will not take the pull request as it stands, and more waiting will not change
 * that: a conflict, a branch behind its base, a failed check, one held for a person's approval,
 * a draft, or a rule such as a missing review. Checks still running are neither this nor
 * `pullMergeable`.
 */
export const pullBlocked = (read: PullStanding | undefined): boolean => {
  if (read === undefined) return false
  if (read.merging === "conflicting" || read.merging === "behind") return true
  if (read.checks === "failed" || read.held === true) return true
  return pullGreen(read) && (read.isDraft || read.merging === "blocked")
}

const pullMergeable = (read: PullStanding | undefined): boolean =>
  read !== undefined && !pullBlocked(read) && pullGreen(read) && read.merging === "clean"

/** Whether a trak opened to fix the pull request is still live. */
export const pullWorked = (goal: Pick<GoalStanding<string>, "traks" | "pull">): boolean =>
  goal.traks.some((t) => t.status === "live" && goal.pull?.fixing.includes(t.id) === true)

/**
 * The gate the goal stands at, `failed` for a composer turn the provider lost, `idle`, or what
 * its pull request waits for: `mergeable` for the Merge press, and `blocked` where GitHub will
 * not take it and no trak opened since is working on that. `undefined` where it needs nobody.
 * What GitHub said before a composer turn ended is `stale` and asks for nobody: the turn may
 * have pushed the fix, and the next reading says.
 *
 * **A pause hides idle alone.** The person who paused a goal knows why nothing moves, while a
 * gate, a failure or a pull request is still theirs to answer.
 */
export const goalNeed = <Gate extends string>(goal: GoalStanding<Gate>): GoalNeed<Gate> => {
  switch (goal.state._tag) {
    case "AtGate":
      return goal.state.gate
    case "Failed":
      return "failed"
    case "Watching":
      return goal.paused || [...goal.traks, ...goal.subgoals].some((w) => w.status === "live")
        ? undefined
        : "idle"
    case "AwaitingMerge": {
      if (goal.pull === undefined || goal.pull.stale === true) return undefined
      if (pullMergeable(goal.pull.read)) return "mergeable"
      return pullBlocked(goal.pull.read) && !pullWorked(goal) ? "blocked" : undefined
    }
    case "Composing":
    case "Done":
    case "Dropped":
      return undefined
  }
}

/** What `goalNeed` answers, over one side's gates. */
export type GoalNeed<Gate extends string> =
  | Gate
  | "failed"
  | "idle"
  | "mergeable"
  | "blocked"
  | undefined
