/**
 * What a goal gate asks, read off the move that opened it — what the Chat tab's card is
 * fed — and how a press on that card is sent.
 */

import type {
  GoalDto,
  GoalActionDto,
  GoalActionRequestDto,
  GoalDetailDto,
  GoalDraftDto,
  GoalEventDto,
  GoalServerRequestDto,
  PlannedSubgoalDto,
  PlannedTrakDto,
  QuestionDto,
} from "../../../api/types"
import type { Answered } from "../../trak-detail/filed"
import type { Answering, Sent } from "../../trak-detail/useAnswer"
import type { AnsweringServer } from "../../trak-detail/useAnswerServer"
import type { GateMoveDto } from "../thread"
import type { GoalAct } from "../useGoalAct"

export type GateAsk =
  | { readonly _tag: "file"; readonly draft: GoalDraftDto }
  | {
      readonly _tag: "plan"
      readonly traks: readonly PlannedTrakDto[]
      readonly subgoals: readonly PlannedSubgoalDto[]
    }
  | { readonly _tag: "escalation"; readonly questions: readonly QuestionDto[] }
  | { readonly _tag: "action"; readonly request: GoalActionRequestDto }
  | { readonly _tag: "done"; readonly summary: string }

/**
 * Where Confirm done sends the goal's branch. A sub-goal's `merge`s into its parent's goal
 * branch at the press; a top goal's opens a `pull` request into the default branch, and the
 * goal waits for it.
 */
export interface DoneMerge {
  readonly by: "merge" | "pull"
  readonly from: string
  readonly into: string
}

/**
 * `base` is the default branch, `pullBase`'s: named in words where nobody has said which it
 * is. `undefined` is a goal whose Confirm sends nothing anywhere: one with no goal branch.
 */
export const doneMergeOf = (
  goal: Pick<GoalDto, "branch" | "parent">,
  base: string | undefined,
): DoneMerge | undefined => {
  if (goal.branch === undefined) return undefined
  if (goal.parent === undefined)
    return { by: "pull", from: goal.branch, into: base ?? "the default branch" }
  return goal.parent.branch === undefined
    ? undefined
    : { by: "merge", from: goal.branch, into: goal.parent.branch }
}

/** Every ask but the question and the work asked by hand, which have cards of their own. */
export type CardAsk = Exclude<GateAsk, { readonly _tag: "escalation" | "action" }>

export type OwnerAskedDto = Extract<GateMoveDto, { readonly _tag: "OwnerAsked" }>

/** Every gate move but the one asking the owner, which draws a trak's cards — `OwnerAskCard`. */
export const askOfMove = (move: Exclude<GateMoveDto, OwnerAskedDto>): GateAsk => {
  switch (move._tag) {
    case "GoalDrafted":
      return { _tag: "file", draft: move.draft }
    case "PlanProposed":
      return { _tag: "plan", traks: move.traks, subgoals: move.subgoals ?? [] }
    case "Escalated":
      return { _tag: "escalation", questions: move.questions }
    case "ActionRequested":
      return {
        _tag: "action",
        request: {
          title: move.title,
          steps: move.steps,
          why: move.why,
          ...(move.trak === undefined ? {} : { trak: move.trak }),
        },
      }
    case "DoneProposed":
      return { _tag: "done", summary: move.summary }
  }
}

/**
 * What a person answered this escalation: the first `Answer` after it in the log, before
 * the next escalation. `undefined` is one nobody answered — the composer moved past it.
 */
export const answerTo = (
  log: readonly GoalEventDto[],
  move: Extract<GateMoveDto, { readonly _tag: "Escalated" }>,
): Answered | undefined => {
  for (const e of log.slice(log.indexOf(move) + 1)) {
    if (e._tag === "Escalated") return undefined
    if (e._tag === "GoalActed" && e.action._tag === "Answer")
      return {
        answers: e.action.answers,
        ...(e.action.note === undefined ? {} : { note: e.action.note }),
      }
  }
  return undefined
}

/** `QuestionsCard`'s form, sent as the goal's `Answer`: every answer, and the note apart. */
export const answerAction = (sent: Sent): GoalActionDto => ({
  _tag: "Answer",
  answers: sent.answers,
  ...(sent.note === undefined ? {} : { note: sent.note }),
})

/** The goal's one press hook, as the `Answering` the question form takes. */
export const answeringOf = (act: GoalAct): Answering => ({
  send: (sent) => {
    act.act(answerAction(sent))
  },
  isPending: act.isPending,
  disabled: act.disabled,
  said: act.said,
})

/**
 * The person's report on work asked of them, as the goal's `Reported`. A note is trimmed and
 * sent only where something is left; one that could not be done is refused without one,
 * since the composer cannot act on "couldn't" alone — `undefined` is that refusal.
 */
export const reportAction = (done: boolean, note: string): GoalActionDto | undefined => {
  const said = note.trim()
  if (!done && said === "") return undefined
  return { _tag: "Reported", done, ...(said === "" ? {} : { note: said }) }
}

/**
 * The server request `move` made, which only the owner's detail holds. **The k-th
 * `OwnerAsked` is the k-th request**: the engine lists one per ask in the log's order, and a
 * call the CLI gave no id has nothing else to pair by.
 */
export const requestOf = (
  { log, serverRequests }: Pick<GoalDetailDto, "log" | "serverRequests">,
  move: OwnerAskedDto,
): GoalServerRequestDto | undefined =>
  serverRequests?.[log.filter((e) => e._tag === "OwnerAsked").indexOf(move)]

/** The goal's one press hook, as the server request's footer takes it. */
export const answeringServerOf = (act: GoalAct): AnsweringServer => ({
  send: (connected) => {
    act.act({ _tag: "AnswerServer", connected })
  },
  pending: act.pressed?._tag === "AnswerServer" ? act.pressed.connected : undefined,
  disabled: act.disabled,
  said: act.said,
})

/**
 * Why the chat bar is closed at the `owner` gate, where the engine takes no chat: the owner
 * has the request to answer, and anyone else waits on them. `undefined` at any other state.
 */
export const closedForOwner = ({
  goal,
  serverRequests,
}: Pick<GoalDetailDto, "goal" | "serverRequests">): string | undefined => {
  if (goal.state._tag !== "AtGate" || goal.state.gate !== "owner") return undefined
  return serverRequests === undefined
    ? "The composer is waiting on the goal's owner"
    : "Answer the request above"
}
