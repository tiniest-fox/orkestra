// What a goal needs a person for, if anything. One copy, here, where the engine and the
// client both reach it: the engine records when a need began (`GoalDto.waitingSince`) and the
// client says what it is (`goalAsk`), so a second copy of the rule could give a goal a time
// and no ask, or an ask and no time.

/** The fields the rule reads, which the engine's own goal and the wire's `GoalDto` both have. */
interface GoalStanding {
  readonly state:
    | {
        readonly _tag: "AtGate"
        readonly gate: "file" | "plan" | "escalation" | "action" | "done"
      }
    | { readonly _tag: "Composing" | "Watching" | "Failed" | "Done" | "Dropped" }
  readonly paused: boolean
  readonly traks: readonly { readonly status: "live" | "landed" | "dropped" }[]
  readonly subgoals: readonly { readonly status: "live" | "done" | "dropped" }[]
}

/**
 * The gate the goal stands at, `failed` for a composer turn the provider lost, or `idle` —
 * the states only a person moves a goal on from. `undefined` where it needs nobody.
 *
 * **A pause hides idle alone.** The person who paused a goal knows why nothing moves, while a
 * gate or a failure is still theirs to answer.
 */
export const goalNeed = (goal: GoalStanding) => {
  switch (goal.state._tag) {
    case "AtGate":
      return goal.state.gate
    case "Failed":
      return "failed"
    case "Watching":
      return goal.paused || [...goal.traks, ...goal.subgoals].some((w) => w.status === "live")
        ? undefined
        : "idle"
    case "Composing":
    case "Done":
    case "Dropped":
      return undefined
  }
}
