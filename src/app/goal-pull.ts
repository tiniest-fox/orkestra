// A top goal's pull request, from the press that opens it to the merge that ends the goal:
// Confirm and `Reopen` open it, the forge sweep hands on what GitHub says of it, and the
// Merge press merges it.
//
// **Its own file so the sweep can close a goal without importing the goal routes.** Every
// append is made under the goal's permit, from the goal as read under it: the sweep asked
// GitHub about a goal that a press, a tool call or a turn may have moved since.
//
// **Only GitHub saying `merged` ends the goal.** A forge that could not be asked, a branch it
// was not heard on and a mergeability it has not worked out append nothing, so the goal waits.

import { Data, Effect, Either } from "effect"
import { GoalBranchRefusedDto, NotParkedDto, PullNotMergedDto } from "@orkestra/shared/dto/common"
import { goalNeed } from "@orkestra/shared/goal-need"
import {
  BranchName,
  CommitSha,
  type GitHubRefused,
  githubRefused,
  type GoalStanding,
  type MergeMethod,
} from "../vcs/index.js"
import { Forge } from "../vcs/ports/forge.js"
import { Vcs } from "../vcs/ports/vcs.js"
import type { PullRequestSummary } from "../vcs/types/pull-request.js"
import {
  applyGoalEvent,
  type Goal,
  goalAtRest,
  GoalEvents,
  pullProblem,
  type PullReading,
  sameReading,
} from "../workflow/domain/goal.js"
import type { GoalId, UserId } from "../workflow/domain/trak.js"
import { GoalStore } from "../workflow/ports/goal-store.js"
import { Locks } from "../workflow/ports/locks.js"
import { readAgainOnConflict } from "../workflow/ports/store-errors.js"
import { asEngineAction } from "./engine-actions.js"
import { GoalDrives, goalOf, releaseHolds, told } from "./goal-drives.js"
import { HostGit } from "./host-git.js"
import { NO_PULL_REQUEST } from "./merge-destination.js"

/** The goal's branch, where its file names one — what its traks are cut from and land on. */
export const goalBranchOf = (goal: Goal): BranchName | undefined =>
  goal.spec?.branch === undefined ? undefined : BranchName.make(goal.spec.branch)

/** A goal's branch refused, with GitHub's refusal where a write to GitHub is what failed. */
export const refusedBranch = (reason: string, github?: GitHubRefused) =>
  GoalBranchRefusedDto.make({ reason, ...(github === undefined ? {} : { github }) })

/**
 * The engine's checkout of the goal branch goes once the goal has ended; the branch stays
 * on `origin`, the person's from here. A failure is logged: a checkout left behind is
 * removed by the next goal end that asks, and a merge after this one makes it again.
 */
export const leaveGoalCheckout = (goal: Goal) =>
  goal.spec?.branch === undefined
    ? Effect.void
    : Effect.flatMap(Vcs, (vcs) => vcs.removeGoalCheckout(goal.id)).pipe(
        Effect.catchTag("GitFailed", (e) =>
          Effect.logWarning(`goal ${goal.id}: its goal checkout was not removed: ${e.reason}`),
        ),
      )

/** Commits a person has to go and find, each by its short sha and where it is. */
const whereabouts = (tips: GoalStanding["unlanded"]): string =>
  tips
    .map((tip) => `${tip.commit.slice(0, 12)} at ${tip.at.map((at) => `\`${at}\``).join(" and ")}`)
    .join(", ")

/** Why nobody could say whether a commit merged, and which of the two was asked. */
interface Unread {
  readonly why: string
  readonly asked: "forge" | "git"
}

/**
 * The tips of a goal branch that no merged pull request from it into `base` landed: a merge
 * lands its head and every commit beneath it, so a copy older than the head is landed too.
 * `Left` where the forge could not list what merged, or git could not read its history —
 * never a tip called unmerged on half an answer.
 */
const unmergedOf = (branch: BranchName, base: BranchName, tips: GoalStanding["unlanded"]) =>
  Effect.gen(function* () {
    const vcs = yield* Vcs
    const merged = yield* (yield* Forge).mergedHeads(branch, base)
    if (merged._tag === "Unavailable") {
      return Either.left<Unread>({ why: merged.why, asked: "forge" })
    }
    const heads = merged.commits.map((sha) => CommitSha.make(sha))
    const unmerged = yield* Effect.either(
      Effect.filter(tips, (tip) =>
        Effect.map(vcs.historyHolds(heads, tip.commit), (landed) => !landed),
      ),
    )
    return Either.mapLeft(unmerged, (e): Unread => ({ why: e.reason, asked: "git" }))
  })

/** What Confirm, or `Reopen`, found to do about the goal's branch. */
type PullOpening = Data.TaggedEnum<{
  /** Nothing the default branch lacks, or no goal branch: the goal is over. */
  Nothing: {}
  Opened: { readonly url: string; readonly base: string }
  Refused: { readonly refusal: ReturnType<typeof refusedBranch> }
}>
const PullOpening = Data.taggedEnum<PullOpening>()

const refusedOpening = (reason: string, github?: GitHubRefused) =>
  PullOpening.Refused({ refusal: refusedBranch(reason, github) })

/**
 * Confirm done on a goal with a goal branch, settled by what the branch still holds that
 * the default branch does not:
 *
 * - **nothing**, whether or not `origin` still has the branch: no pull request, and the
 *   goal closes;
 * - **unmerged work, on `origin`**: the engine's checkout pushed, where a push after a merge
 *   failed, then one pull request into the default branch opened or updated, under the
 *   goal's title and its finished state. Nothing is merged — that is a person's — and the
 *   goal awaits it;
 * - **unmerged work, and the branch gone from `origin`**: refused, naming where the commits
 *   are. The branch is not made again, since somebody deleted it.
 *
 * Git answers first, and the forge is asked only about a commit git cannot show landed
 * (`unmergedOf`). The refusal where anything fails, a question neither could answer
 * included, so the goal stays at its gate and the next press tries again.
 *
 * A pull request closed without merging is what `Reopen` offers again: the same rules, and
 * that pull request opened rather than a new one, where GitHub allows it.
 */
export const openGoalPull = (goal: Goal) =>
  Effect.gen(function* () {
    const spec = goal.spec
    const branch = goalBranchOf(goal)
    if (spec === undefined || branch === undefined) return PullOpening.Nothing()
    const vcs = yield* Vcs
    const read = yield* Effect.either(vcs.goalStanding(goal.id, branch))
    if (Either.isLeft(read)) {
      return refusedOpening(
        `what \`${branch}\` still holds could not be read: ${read.left.reason}`,
        read.left.github,
      )
    }
    const { base, onOrigin, unlanded } = read.right
    if (unlanded.length === 0) return PullOpening.Nothing()
    const settled = yield* unmergedOf(branch, base, unlanded)
    if (Either.isLeft(settled)) {
      const { why, asked } = settled.left
      const unread = `whether a merged pull request into \`${base}\` holds ${whereabouts(unlanded)} could not be read: ${why}`
      return onOrigin
        ? refusedOpening(unread, asked === "forge" ? githubRefused("open", branch, why) : undefined)
        : refusedOpening(`\`${branch}\` is gone from \`origin\`, and ${unread}`)
    }
    const unmerged = settled.right
    if (unmerged.length === 0) return PullOpening.Nothing()
    if (!onOrigin) {
      return refusedOpening(
        `\`${branch}\` is gone from \`origin\`, and unmerged commits remain: ${whereabouts(unmerged)}`,
      )
    }
    const sent = yield* Effect.either(vcs.pushGoal(goal.id, branch))
    if (Either.isLeft(sent)) {
      return refusedOpening(
        `\`${branch}\` could not be pushed: ${sent.left.reason}`,
        sent.left.github,
      )
    }
    const opened = yield* (yield* Forge).openPullRequest(
      branch,
      base,
      spec.title,
      spec.finished,
      standsClosed(goal) ? goal.pull?.url : undefined,
    )
    return opened._tag === "Opened"
      ? PullOpening.Opened({ url: opened.url, base })
      : refusedOpening(
          `the pull request from \`${branch}\` into \`${base}\` could not be opened: ${opened.why}`,
          githubRefused("open", branch, opened.why),
        )
  })

const standsClosed = (goal: Goal): boolean =>
  goal.state._tag === "AtGate" && goal.state.gate === "closed"

/**
 * Whether the engine's checkout of the goal branch still holds a commit that is neither on
 * `origin` nor in what merged — nothing else has it. `true` where nobody could say.
 */
const checkoutHoldsWork = (goal: Goal, branch: BranchName, base: BranchName) =>
  Effect.gen(function* () {
    const { unlanded } = yield* (yield* Vcs).goalStanding(goal.id, branch)
    const here = unlanded.filter((tip) => !tip.at.includes(`origin/${branch}`))
    if (here.length === 0) return false
    const unmerged = yield* unmergedOf(branch, base, here)
    return Either.isLeft(unmerged) || unmerged.right.length > 0
  }).pipe(Effect.catchTag("GitFailed", () => Effect.succeed(true)))

/**
 * The goal's pull request merged: its running turn killed as a drop kills it, the holds its
 * pause put on taken off, and the goal done — from whatever it was doing. Its live traks carry
 * on as ordinary ones. Called under the goal's permit.
 *
 * **The checkout goes last, and only where nothing would go with it**: a commit it alone holds
 * is kept, and logged for the person to find. The goal is at rest from the append on, so this
 * is an engine action until the update after the merge has been started.
 */
const pullMerged = (goal: Goal, url: string, base: string, by?: UserId) =>
  asEngineAction(
    Effect.gen(function* () {
      yield* (yield* GoalDrives).halt(goal.id)
      if (goal.paused) yield* releaseHolds(goal)
      yield* (yield* GoalStore).append(goal.id, [GoalEvents.pullMerged(url, by)], {
        after: goal.logged,
      })
      const branch = goalBranchOf(goal)
      if (branch !== undefined && (yield* checkoutHoldsWork(goal, branch, BranchName.make(base)))) {
        yield* Effect.logWarning(
          `goal ${goal.id}: its goal checkout is kept, since it may hold commits of \`${branch}\` that never reached \`origin\``,
        )
      } else {
        yield* leaveGoalCheckout(goal)
      }
      yield* (yield* HostGit).afterMerge(base)
    }),
  )

/** The number a pull request's address ends in, where it ends in one. */
const numberIn = (url: string): number => Number(/\/(\d+)$/.exec(url)?.[1] ?? 0)

/**
 * Whether what the forge named is this goal's pull request: into the base it was opened into,
 * and no older than it — a listing can lag a pull request just opened and name the one before.
 */
const isGoalPull = (goal: Goal, pull: Pick<PullRequestSummary, "base" | "number">): boolean =>
  goal.pull !== undefined && pull.base === goal.pull.base && pull.number >= numberIn(goal.pull.url)

const readingOf = (
  { number, url, state, merging, checks, isDraft, decision, head }: PullRequestSummary,
  held: boolean,
  settled: boolean,
): PullReading | undefined => {
  if (state === "merged") return undefined
  // A closed one is asked for no mergeability, so not knowing it is no reason to wait.
  if (merging === "unknown" && state === "open") return undefined
  return {
    number,
    url,
    state,
    merging: merging === "unknown" ? "blocked" : merging,
    checks,
    isDraft,
    ...(decision === undefined ? {} : { decision }),
    ...(head === undefined ? {} : { head }),
    ...(held ? { held } : {}),
    ...(settled ? { settled } : {}),
  }
}

/**
 * Whether the log already holds this head's checks as settled. The sweep's own memory is empty
 * after a restart, and on an engine copy that has just taken the sweep over: read by that memory
 * alone, a pull request nothing changed on would be logged as unsettled, and its person told
 * again once it settled.
 */
const settledOnLog = (read: PullReading | undefined, pull: PullRequestSummary): boolean =>
  read?.settled === true &&
  read.url === pull.url &&
  read.head === pull.head &&
  read.checks === pull.checks

/**
 * What the sweep read of `asked`'s pull request, put on its log where it says something new,
 * and the person told where that begins something only they can move. A merge ends the goal.
 * A problem its composer can fix — `pullProblem` — is filed beside the reading and wakes it;
 * `failed` asks the forge which checks failed, and is run only for one being filed.
 *
 * `asked` is the goal as it stood before the forge was asked. Where its pull request was
 * opened again since, or a composer turn ended that may have pushed to it, the answer is
 * about what stood before, and the next tick asks.
 *
 * `settled` is the sweep's memory of the tick before; the log's own word counts as well —
 * `settledOnLog`.
 */
export const hearGoalPull = (
  asked: Goal,
  pull: PullRequestSummary,
  {
    held,
    settled,
    failed,
  }: {
    readonly held: boolean
    readonly settled: boolean
    readonly failed: Effect.Effect<readonly string[], never, Forge>
  },
) =>
  Effect.gen(function* () {
    const goals = yield* GoalStore
    const woke = yield* (yield* Locks).withGoal(asked.id)(
      readAgainOnConflict(
        Effect.gen(function* () {
          const goal = yield* goalOf(goals, asked.id)
          if (goal?.pull === undefined || goalAtRest(goal.state)) return false
          if (goal.pull.openedAt !== asked.pull?.openedAt || !isGoalPull(goal, pull)) return false
          if (pull.state === "merged") {
            yield* pullMerged(goal, pull.url, goal.pull.base)
            return false
          }
          if (goal.pull.stale && asked.pull?.stale !== true) return false
          const reading = readingOf(pull, held, settled || settledOnLog(goal.pull.read, pull))
          if (reading === undefined) return false
          const says = goal.pull.stale || !sameReading(goal.pull.read, reading)
          const read = says ? [GoalEvents.pullRead(reading)] : []
          const problem = pullProblem(read.reduce(applyGoalEvent, goal))
          const filed =
            problem === undefined
              ? []
              : [GoalEvents.pullBlocked(problem, problem.kind === "checks" ? yield* failed : [])]
          const events = [...read, ...filed]
          if (events.length === 0) return false
          const heard = events.reduce(applyGoalEvent, goal)
          const append = goals.append(goal.id, events, { after: goal.logged })
          // Counted from before the append: once it is on the log, no later tick tells of it.
          yield* goalNeed(heard) === goalNeed(goal)
            ? append
            : asEngineAction(Effect.zipRight(append, told(heard)))
          return filed.length > 0
        }),
      ),
    )
    if (woke) yield* (yield* GoalDrives).kick(asked.id)
  })

const notMerged = (why: string, github?: GitHubRefused) =>
  PullNotMergedDto.make({ why, ...(github === undefined ? {} : { github }) })

/**
 * The goal ended on `merged`, from a read made after GitHub answered: another engine copy may
 * have appended while it was asked, and this permit does not hold that copy off. Only the read
 * and the append run again, never the push or the merge. Nothing is appended where another
 * writer has ended the goal, or where it no longer stands on that pull request.
 */
const endOnMerge = (
  id: GoalId,
  merged: Pick<PullRequestSummary, "base" | "number" | "url">,
  by?: UserId,
) =>
  readAgainOnConflict(
    Effect.gen(function* () {
      const goal = yield* goalOf(yield* GoalStore, id)
      if (goal?.pull === undefined || goalAtRest(goal.state) || !isGoalPull(goal, merged)) return
      yield* pullMerged(goal, merged.url, goal.pull.base, by)
    }),
  )

/**
 * The Merge press on a goal's pull request, under the goal's permit: what only the engine's
 * checkout holds pushed first, so the merge carries it, then the forge asked to merge. The
 * refusal where the push or the forge refuses, and `undefined` once the forge has accepted.
 *
 * **The goal ends only where the forge then says it merged.** One that accepts into a merge
 * queue has merged nothing yet, and the sweep hears it when it does. An answer naming an older
 * pull request than the goal's is late, and its merge is not this one's — `isGoalPull`: before
 * the merge the press is refused, and after it the goal waits for the sweep.
 */
export const mergeGoalPull = (goal: Goal, method: MergeMethod | undefined, by?: UserId) =>
  asEngineAction(
    Effect.gen(function* () {
      const branch = goalBranchOf(goal)
      if (goal.pull === undefined || branch === undefined) return NotParkedDto.make({})
      const { base, url: standing } = goal.pull
      const forge = yield* Forge
      const found = yield* forge.pullRequest(branch)
      if (found._tag !== "Found") return notMerged(NO_PULL_REQUEST[found._tag])
      const { number, state, base: into } = found.pullRequest
      if (number < numberIn(standing)) {
        return notMerged(
          `GitHub has not named the goal's pull request #${String(numberIn(standing))} yet, only the older #${String(number)}`,
        )
      }
      if (into !== base)
        return notMerged(`the newest pull request of \`${branch}\` is not into \`${base}\``)
      if (state === "closed") return notMerged("the pull request was closed without merging")
      if (state === "merged") {
        yield* endOnMerge(goal.id, found.pullRequest, by)
        return undefined
      }
      const sent = yield* Effect.either((yield* Vcs).pushGoal(goal.id, branch))
      if (Either.isLeft(sent)) {
        return refusedBranch(
          `\`${branch}\` could not be pushed: ${sent.left.reason}`,
          sent.left.github,
        )
      }
      const merged = yield* forge.merge(branch, method)
      if (merged._tag === "Refused") {
        return notMerged(merged.why, githubRefused("merge", `#${String(number)}`, merged.why))
      }
      const after = yield* forge.pullRequest(branch)
      if (after._tag === "Found" && after.pullRequest.state === "merged") {
        yield* endOnMerge(goal.id, after.pullRequest, by)
      }
      return undefined
    }),
  )
