/**
 * Which card ends an opened trak's conversation before the engine answers: one of four, read
 * off the list's row, or none where the row cannot tell which card it would be.
 *
 * **Which presses a card draws is `controls.ts`'s answer**, the one the loaded page asks, so
 * none is drawn early that the loaded card would not have. The plan gate is why it matters:
 * nothing is built there to send back, so its card has Approve and no Recompose.
 *
 * A gate that asks for a command, a reply or a way past a stuck step draws none, and so does
 * one with nothing filed: the loaded page puts those presses elsewhere.
 */

import type { TrakSummaryDto } from "../../api/types"
import { failureWords, type NoticeWords, stoppedWords } from "../../format/failure"
import { runInterrupted } from "../../format/interrupted"
import { mayDrive } from "../../format/sharing"
import { trakLabel } from "../../format/trakLabel"
import {
  archiveOffered,
  finishedPosition,
  mergeOffered,
  recomposeOffered,
  restartOffered,
  workAwaitsApproval,
} from "./controls"
import { endingCell, endingWords, ownStanding } from "./finished/finished"
import type { Standing } from "./pull-request/pullRequest"

export type EarlyCardOf =
  | { readonly kind: "review"; readonly head: string; readonly recompose: boolean }
  | { readonly kind: "questions"; readonly head: string }
  | { readonly kind: "stopped"; readonly words: Pick<NoticeWords, "head" | "warn"> }
  | { readonly kind: "finished"; readonly lead: string; readonly merge: boolean }

type Row = Pick<
  TrakSummaryDto,
  "state" | "running" | "branchMoved" | "waiting" | "parent" | "level"
>

const finishedCard = (row: Row, pull: Standing): EarlyCardOf | undefined => {
  const { state, branchMoved: moved } = row
  const ended = finishedPosition(state)
  if (ended === undefined || !archiveOffered(state)) return undefined
  const child = row.parent !== undefined
  const cell = endingCell({
    merge: mergeOffered(state),
    archive: true,
    standing: pull,
    moved,
    landed: false,
    waiting: row.waiting !== undefined,
    pull: true,
    child,
  })
  return {
    kind: "finished",
    lead: endingWords(ended, ownStanding(pull, child), moved).lead,
    merge: cell === "merge" || cell === "mergePull" || cell === "checking",
  }
}

/** `pull` is where the row's pull request stands, `unknown` where nothing was handed over. */
export const earlyCard = (row: Row, pull: Standing): EarlyCardOf | undefined => {
  const { state, running } = row
  // Its notice is a press and what it costs, which a viewer who may not drive never sees.
  if (runInterrupted(state, running))
    return mayDrive(row.level) ? { kind: "stopped", words: stoppedWords } : undefined
  switch (state._tag) {
    case "AwaitingProposal":
      return {
        kind: "review",
        head: trakLabel(state, row.branchMoved).label ?? "",
        recompose: recomposeOffered(state, running),
      }
    case "AwaitingComposerAnswers":
      return { kind: "questions", head: "The composer has questions" }
    case "AwaitingHuman":
      switch (state.kind) {
        case "answers":
          return { kind: "questions", head: "Has questions" }
        case "approval":
        case "checks":
          return workAwaitsApproval(state)
            ? {
                kind: "review",
                head: "Filed its work",
                recompose: recomposeOffered(state, running),
              }
            : undefined
        case "stuck":
        case "conversation":
        case "permission":
          return undefined
      }
    // oxlint-disable-next-line no-fallthrough -- the inner switch returns on every kind
    case "Failed":
      return restartOffered(state, running)
        ? mayDrive(row.level)
          ? { kind: "stopped", words: failureWords(state) }
          : undefined
        : finishedCard(row, pull)
    case "Finished":
      return finishedCard(row, pull)
    case "AwaitingComposerChat":
    case "Preparing":
    case "Composing":
    case "AgentWorking":
    case "Stopping":
    case "CheckRunning":
    case "ConditionRunning":
    case "HandingOff":
    case "Spawning":
    case "AwaitingChildren":
    case "Joining":
    case "Committing":
    case "Effecting":
    case "Integrating":
    case "Abandoning":
    case "Merging":
    case "Closing":
    case "Closed":
    case "Merged":
    case "Abandoned":
      return undefined
  }
}
