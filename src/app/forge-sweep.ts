// The forge sweep: every finished trak a goal opened or set to merge itself, and every goal
// awaiting its own pull request's merge, asked about on GitHub once a minute — a trak
// archived once its pull request has merged, and merged once GitHub says it would go in.
//
// **Why a goal needs it.** A trak holds at `Finished` until somebody archives it, and a
// goal hears an ending only from the trak's own log — so without this, a goal waits on
// a person's archive press to learn that work it opened has landed. The archive here is
// the same `Closed` a person's press appends; asking the forge as it removes the branch
// is what ends the trak `Merged`, and `Merged` is what wakes the goal as `landed`. Nothing
// is written to the goal's log about a trak from here: `drop_trak` records a drop first, and an archive
// that did the same would hide the landing from the watcher.
//
// **Auto-merge is the second arm**, for any trak born with it, in a goal or not. A pull
// request that merges cleanly with its checks passed, or with none run, on one head commit
// two ticks running is merged on the forge, and the next tick hears the merge like any
// other. One that conflicts, or whose checks failed, sends the trak back to its own
// composer with what the forge said; `AUTO_MERGE_SENDS` of those without a merge, and the
// sweep records that it stopped. It stops as well where nothing the trak pushes could help:
// a merge the forge's protection holds with the checks green, or `MERGE_REFUSALS` merges in
// a row the forge turned down. A mergeability the forge has not worked out yet, a check
// still running and a draft are all *not yet*: asked again next tick, and never counted. A
// check the forge holds for a person's approval is *not yet* too, and the one the sweep
// records — `AutoMergeHeld`, on a change alone — since only a person moves it.
//
// **With no `origin` the auto-merge arm is local.** There is no forge to ask, so a trak that
// merges itself is merged into the branch the project's checkout is on, as the Merge press
// merges it; a conflict sends it back and counts as a pull request's does.
//
// **What it remembers between ticks is in memory**, as the condition sweep's is: which head
// last read `none` or `passed`, and how many merges in a row were refused. A restart
// forgets both, which costs one more tick before a merge and resets a refusal count —
// never a merge that should not happen. A host may stop the engine between ticks, so one that
// left a refused merge to try again holds it — `forgePass`. A goal's pull request that settled
// before the restart stays settled, because its log says so — `settledOnLog` in `goal-pull.ts`.
//
// **What is left alone.** A person's trak outside a goal is never archived from here,
// and one whose pull request is still open is not archived either. A trak resting on a
// wait is never archived: archiving it would drop the step it is waiting to run, and the
// condition sweep is what answers it.
//
// **Auto-merge goes ahead past a wait the merge answers** — `merged`, `deployed`, or a
// time on an entry that also waits for one of them — since nothing else would merge the
// trak and the wait would never end. A wait on a project's script, such as a review still
// running, or a time on an entry with no `wait_for`, holds the merge: `mergesPastWait`.
// With no `origin` a time wait holds it whatever the entry says — `stillMergingLocally`.
//
// **A goal's own pull request is watched in the same call**, from the Confirm that opens it
// until it merges: what GitHub says goes to `hearGoalPull` in `goal-pull.ts`, which is where a
// goal's log is written, and where a conflict or a failed check is filed for the goal's
// composer. The sweep never merges it — that is a person's, whatever the goal's
// auto-merge says about its traks.
//
// Here rather than in `workflow/` for `conditions.ts`'s reason: it drives nothing itself
// and takes no key while it asks. One listing call per tick covers every trak it watches,
// and each archive, send and stop goes through `Drives.startIfStill`, which re-reads the
// trak under the permit — so a person's press during the forge call wins over it.

import { type Duration, Effect, Ref, Schedule } from "effect"
import { PULL_REQUEST_BRANCH_LIMIT } from "@orkestra/shared/dto/forge"
import { CommitSha } from "../vcs/index.js"
import { Forge } from "../vcs/ports/forge.js"
import { Vcs } from "../vcs/ports/vcs.js"
import type { PullRequestSummary } from "../vcs/types/pull-request.js"
import type { BranchName } from "../vcs/types/worktree.js"
import { sendsSpent } from "../workflow/domain/attention.js"
import { type Event, Events } from "../workflow/domain/event.js"
import { awaitsPull, type Goal } from "../workflow/domain/goal.js"
import { archivable, stillMerging, watched } from "../workflow/domain/owed.js"
import {
  type ReentryCause,
  type StopCause,
  type Trak,
  type GoalId,
  type TrakId,
  engineWait,
  waitingAt,
} from "../workflow/domain/trak.js"
import { GoalStore } from "../workflow/ports/goal-store.js"
import { heldJob } from "../workflow/ports/locks.js"
import { Store } from "../workflow/ports/store.js"
import { StartReads } from "../workflow/ports/start-reads.js"
import { liveTrak } from "./archive.js"
import { BootPasses } from "./boot-passes.js"
import { ENGINE_ASKED_EVERY } from "./conditions.js"
import { Drives } from "./drive.js"
import { asEngineAction, type EngineActions } from "./engine-actions.js"
import { goalOf } from "./goal-drives.js"
import { goalBranchOf, hearGoalPull } from "./goal-pull.js"
import { HostGit } from "./host-git.js"
import { destinationDirty, wouldConflict } from "./merge-destination.js"

/**
 * `stillMerging`, for the local arm: a time wait is never merged past here, even on an
 * entry that also waits for the merge. `Merged` made here closes a trak resting on one,
 * dropping the step, where on GitHub the condition sweep asks the time and then `merged`.
 */
const stillMergingLocally = (trak: Trak): boolean =>
  stillMerging(trak) && (waitingAt(trak) === undefined || engineWait(trak) !== undefined)

/**
 * How many merges in a row the forge may turn down, on a pull request the listing read as
 * mergeable, before the sweep stops. One is the world moving between the two calls — see
 * `ForgeShape.merge` — and is asked again; several running is something the listing
 * cannot see, and asking every minute forever tells nobody.
 */
const MERGE_REFUSALS = 3

/** A rollup that merges only once it has held — see `settled`. */
type Holding = "none" | "passed"

/** The head commit the last tick read a `Holding` rollup on, and which one it read. */
interface Held {
  readonly checks: Holding
  readonly head: string
}

/** Whose pull request it is: a trak's, or a goal's own. */
type Pulled = TrakId | GoalId

/**
 * What the sweep carries from one tick to the next, per pull request: what the last tick read on
 * which head, where that was a rollup that has to hold, and how many merges in a row the
 * forge has refused. `retrying` is whether the last tick left a refused merge to try again.
 */
interface Memory {
  readonly heldOn: ReadonlyMap<Pulled, Held>
  readonly refusals: ReadonlyMap<TrakId, number>
  readonly retrying: boolean
}

/** A sweep's memory, empty — what `startForgeSweep` begins with, and each test case. */
export const sweepMemory: Effect.Effect<Ref.Ref<Memory>> = Ref.make<Memory>({
  heldOn: new Map(),
  refusals: new Map(),
  retrying: false,
})

const onlyFor = <K extends Pulled, V>(
  m: ReadonlyMap<K, V>,
  ids: ReadonlySet<Pulled>,
): ReadonlyMap<K, V> => new Map([...m].filter(([id]) => ids.has(id)))

/** `m` with `id` set to `v`, or without it where `v` is absent. */
const withEntry = <K extends Pulled, V>(m: ReadonlyMap<K, V>, id: K, v: V | undefined) => {
  const next = new Map(m)
  if (v === undefined) next.delete(id)
  else next.set(id, v)
  return next
}

/** What the forge's word on an open pull request asks of an auto-merging trak. */
type Verdict = "merge" | "wait" | "Blocked" | ReentryCause["_tag"]

/**
 * A conflict is read before the checks: the merge of the base it sends the trak back for
 * pushes a new head, and the checks run again on that. `blocked` is read only once the
 * checks are green, since a protection rule requiring them holds the merge until then.
 *
 * `held` is whether a `none` or `passed` rollup has held — see `settled`. **Every verdict
 * that reads the checks as green waits on it, the stop as much as the merge**: protection
 * that requires checks reports `blocked` while a fresh head's CI has not registered, which
 * reads `none` or `passed`, and a stop made then is permanent.
 */
const verdictOf = (pull: PullRequestSummary, held: boolean): Verdict => {
  if (pull.merging === "conflicting" || pull.merging === "behind") return "Conflict"
  if (pull.checks === "failed") return "Checks"
  const green = (pull.checks === "passed" || pull.checks === "none") && held
  if (!green || pull.isDraft) return "wait"
  if (pull.merging === "blocked") return "Blocked"
  return pull.merging === "clean" ? "merge" : "wait"
}

/**
 * Whether a `none` or `passed` has held: the same head read the same rollup last tick, so
 * the first reading is never enough. A just-pushed head reads `none` until its CI
 * registers, which is the same word a repository with no CI says. It can read `passed`
 * just as early: a workflow whose every job is skipped completes in a second or two, the
 * forge counts skipped as success, and the real CI's runs have not registered yet. Any
 * other reading forgets the head, so a `running` between two `passed` starts it over. A
 * head the forge did not name never settles.
 */
const settled = (memory: Ref.Ref<Memory>, id: Pulled, pull: PullRequestSummary) =>
  Ref.modify(memory, (m): readonly [boolean, Memory] => {
    const { checks, head } = pull
    const holding = checks === "none" || checks === "passed"
    const before = m.heldOn.get(id)
    const now = holding && head !== undefined ? { checks, head } : undefined
    return [
      now !== undefined && before?.checks === now.checks && before.head === now.head,
      { ...m, heldOn: withEntry(m.heldOn, id, now) },
    ]
  })

/** Every trak the sweep watches now. A log this build cannot decode is left out. */
const watchedTraks = Effect.gen(function* () {
  const found: Trak[] = []
  for (const id of yield* (yield* Store).list()) {
    const live = yield* liveTrak(id).pipe(
      Effect.catchTag("StoreUndecodable", (e) =>
        Effect.as(Effect.logWarning(`forge sweep: left out: ${e.reason}`), undefined),
      ),
    )
    if (live !== undefined && watched(live.trak)) found.push(live.trak)
  }
  return found
})

/** The branches in runs the forge answers about in one call. */
const inRuns = <A>(all: readonly A[], size: number): readonly (readonly A[])[] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, i) =>
    all.slice(i * size, (i + 1) * size),
  )

/**
 * Archive it, unless something moved it since it was read. `busy` is next tick's.
 *
 * The merge commit rides the close, so the removal records it rather than asking the
 * forge again: a second call that failed would end merged work `Closed`, which its goal
 * reads as a person putting it down.
 */
const archive = (trak: Trak, merged?: CommitSha) =>
  Effect.flatMap(Drives, (drives) =>
    drives.startIfStill(trak.id, Events.closed(merged), archivable),
  )

/**
 * The checks that failed on the head commit, by name — one more call, made only for a
 * trak about to be sent back for them, or a goal's composer about to be woken. The forge
 * being unreachable names none rather than waiting: the listing has already said they failed.
 */
const failedChecks = (branch: BranchName) =>
  Effect.map(
    Effect.flatMap(Forge, (forge) => forge.pullRequest(branch)),
    (answer) =>
      answer._tag === "Found"
        ? answer.pullRequest.checks.filter((c) => c.verdict === "failed").map((c) => c.name)
        : [],
  )

/**
 * The checks on the head commit that wait for a person's approval, by name — one more call,
 * made only where the listing saw one. `undefined` where the forge did not answer, which is
 * no word on the hold. Required or not: the sweep merges on a finished rollup, so any held
 * check keeps the merge waiting.
 */
const heldChecks = (branch: BranchName) =>
  Effect.map(
    Effect.flatMap(Forge, (forge) => forge.pullRequest(branch)),
    (answer) =>
      answer._tag === "Found"
        ? [
            ...new Set(
              answer.pullRequest.checks.filter((c) => c.verdict === "held").map((c) => c.name),
            ),
          ].toSorted()
        : undefined,
  )

/** Record the checks held for approval, where they are not the ones the log already says. */
const recordHeld = (trak: Trak, held: readonly string[]) => {
  const before = trak.autoMerge?.held ?? []
  return before.length === held.length && before.every((name, i) => name === held[i])
    ? Effect.void
    : Effect.flatMap(Drives, (drives) =>
        Effect.asVoid(drives.startIfStill(trak.id, Events.autoMergeHeld(held), stillMerging)),
      )
}

/**
 * What a pull request that is not going in yet says about approval. A draft is recorded as
 * held by nothing, since marking it ready is the person's move before any approval is. The
 * forge failing to name the checks leaves the record as it was.
 */
const noteHeld = (trak: Trak, branch: BranchName, pull: PullRequestSummary) =>
  Effect.gen(function* () {
    const held = pull.held === true && !pull.isDraft ? yield* heldChecks(branch) : []
    if (held !== undefined) yield* recordHeld(trak, held)
  })

/** Stop merging the trak on its own, saying why. */
const stop = (trak: Trak, cause: StopCause) =>
  Effect.flatMap(Drives, (drives) =>
    drives.startIfStill(trak.id, Events.autoMergeStopped(cause), stillMerging),
  )

/** Send the trak back with `what` and `cause`, or record that the sends are spent. */
const sendBack = (trak: Trak, what: string, cause: ReentryCause, base?: string) => {
  const event: Event = sendsSpent(trak)
    ? Events.autoMergeStopped(cause)
    : Events.sentBack(what, cause, base)
  return Effect.flatMap(Drives, (drives) => drives.startIfStill(trak.id, event, stillMerging))
}

/**
 * Send the trak back with what the forge said. A conflict names the pull request's own
 * base, which is what the resolve has to merge.
 */
const sendBackPull = (trak: Trak, pull: PullRequestSummary, cause: ReentryCause) =>
  sendBack(trak, pull.url, cause, cause._tag === "Conflict" ? pull.base : undefined)

/**
 * Merge it by the trak's picked method, and count a refusal: `MERGE_REFUSALS` in a row stop
 * the trak with the forge's last reason. A merge that goes in clears the count, and starts
 * `HostGit.afterMerge` on the pull request's base without holding up the tick.
 *
 * **An engine action, the update started inside it**: no drive carries the merge, so this is
 * what keeps the rest report from reading as at rest between the two.
 */
const merge = (memory: Ref.Ref<Memory>, trak: Trak, branch: BranchName, base?: string) =>
  asEngineAction(
    Effect.gen(function* () {
      const merged = yield* (yield* Forge).merge(branch, trak.mergeMethod)
      const refusals = yield* Ref.modify(memory, (m): readonly [number, Memory] => {
        const count = merged._tag === "Refused" ? (m.refusals.get(trak.id) ?? 0) + 1 : 0
        const remembered = count === 0 || count >= MERGE_REFUSALS ? undefined : count
        return [
          count,
          {
            ...m,
            refusals: withEntry(m.refusals, trak.id, remembered),
            retrying: m.retrying || remembered !== undefined,
          },
        ]
      })
      if (merged._tag === "Merged") {
        if (base !== undefined) yield* (yield* HostGit).afterMerge(base)
        return undefined
      }
      yield* Effect.logWarning(`forge sweep: ${trak.id} was not merged: ${merged.why}`)
      if (refusals < MERGE_REFUSALS) return undefined
      return yield* stop(trak, { _tag: "Refused", why: merged.why })
    }),
  )

/** The auto-merge arm, for one trak whose pull request is open. */
const autoMerge = (
  memory: Ref.Ref<Memory>,
  trak: Trak,
  branch: BranchName,
  pull: PullRequestSummary,
) =>
  Effect.gen(function* () {
    // Asked on every tick, whatever the mergeability, so the head is recorded on its first
    // `none` or `passed` reading and the second can settle it.
    const verdict = verdictOf(pull, yield* settled(memory, trak.id, pull))
    if (verdict === "wait") return yield* noteHeld(trak, branch, pull)
    if (verdict === "Blocked") return yield* stop(trak, { _tag: "Blocked" })
    if (verdict === "Conflict") return yield* sendBackPull(trak, pull, { _tag: "Conflict" })
    if (verdict === "Checks") {
      const failed = yield* failedChecks(branch)
      return yield* sendBackPull(trak, pull, { _tag: "Checks", failed })
    }
    return yield* merge(memory, trak, branch, pull.base)
  })

/**
 * What one trak's pull request asks of the sweep. A merged one is a goal's to archive —
 * a trak outside a goal stays finished for its person — and an open one is auto-merge's.
 * One that has ended, or is gone, holds nothing for approval any more.
 */
const answer = (
  memory: Ref.Ref<Memory>,
  trak: Trak,
  branch: BranchName,
  pull: PullRequestSummary | undefined,
) => {
  if (pull?.state === "merged") {
    return trak.goal !== undefined && archivable(trak) && pull.mergeCommit !== undefined
      ? Effect.asVoid(archive(trak, CommitSha.make(pull.mergeCommit)))
      : recordHeld(trak, [])
  }
  if (!stillMerging(trak)) return Effect.void
  return pull?.state === "open"
    ? Effect.asVoid(autoMerge(memory, trak, branch, pull))
    : recordHeld(trak, [])
}

/**
 * The local arm, for a trak that merges itself in a project with no `origin`: into its goal
 * branch for a goal's trak, and otherwise into the branch the project's checkout is on, as
 * the Merge press merges, through the same `Merged` event. Uncommitted files in the host's
 * checkout wait for a later tick, as the press refuses over them; a merge that would
 * conflict sends the trak back, counted as a pull request's conflict is.
 *
 * **A detached checkout waits**: there is no branch to name to the resolve, or to merge
 * into. A goal's trak never reads the host's checkout, so neither a detached nor a dirty
 * one holds it up. Git failing to answer is a tick skipped, never a verdict.
 */
const mergeLocally = (trak: Trak) =>
  Effect.gen(function* () {
    // The branch the merge goes into, as `wouldConflict` and the runtime pick it: a goal's
    // trak lands on its goal branch, whatever the host checkout stands on.
    const into =
      trak.goal !== undefined && trak.goalBranch !== undefined
        ? trak.goalBranch
        : yield* (yield* Vcs).hostBranch()
    if (into === undefined) return undefined
    const [dirty] = yield* destinationDirty(trak)
    if (dirty !== undefined) return undefined
    const conflicts = yield* wouldConflict(trak)
    // No prediction is a merge that is not on the table, which is nothing to merge.
    if (conflicts === undefined) return undefined
    if (conflicts) {
      const what = `Merging this branch into \`${into}\` in the project's checkout would conflict.`
      return yield* sendBack(trak, what, { _tag: "Conflict", into })
    }
    return yield* (yield* Drives).startIfStill(trak.id, Events.merged(), stillMergingLocally)
  }).pipe(
    Effect.catchTags({
      GitFailed: (e) =>
        Effect.logWarning(`forge sweep: ${trak.id} was not merged locally: ${e.reason}`),
      StoreUndecodable: (e) =>
        Effect.logWarning(`forge sweep: ${trak.id} was not merged locally: ${e.reason}`),
    }),
  )

/** Every goal whose pull request stands. A log this build cannot decode is left out. */
const awaitingGoals = Effect.gen(function* () {
  const goals = yield* GoalStore
  const found: Goal[] = []
  for (const id of yield* goals.list()) {
    const goal = yield* goalOf(goals, id).pipe(
      Effect.catchTag("StoreUndecodable", (e) =>
        Effect.as(Effect.logWarning(`forge sweep: left out: ${e.reason}`), undefined),
      ),
    )
    if (goal !== undefined && awaitsPull(goal)) found.push(goal)
  }
  return found
})

const leftFor = (goal: Goal, why: string) =>
  Effect.logWarning(`forge sweep: goal ${goal.id}: its pull request was not recorded: ${why}`)

/**
 * What a goal's pull request says, handed to `hearGoalPull`. A check held for approval is
 * asked for by name first, as `noteHeld` asks: the listing's flag may be of a run a later one
 * replaced, and a forge that does not answer that has said nothing this tick.
 */
const hearGoal = (
  memory: Ref.Ref<Memory>,
  goal: Goal,
  branch: BranchName,
  pull: PullRequestSummary,
) =>
  Effect.gen(function* () {
    const green = yield* settled(memory, goal.id, pull)
    const held = pull.held === true && pull.state === "open" ? yield* heldChecks(branch) : []
    if (held === undefined) return
    yield* hearGoalPull(goal, pull, {
      held: held.length > 0,
      settled: green,
      failed: failedChecks(branch),
    })
  }).pipe(
    // The goal moved under the answer, or its log will not read: the next tick asks again.
    Effect.catchTags({
      StoreUndecodable: (e) => leftFor(goal, e.reason),
      StoreConflict: () => leftFor(goal, "its log moved"),
      StoreFenced: () => leftFor(goal, "another engine copy holds it"),
    }),
  )

/** One branch the sweep asks about, and whose it is. */
type Asking =
  | { readonly branch: BranchName; readonly trak: Trak }
  | { readonly branch: BranchName; readonly goal: Goal }

/**
 * Archive every merged one among the traks, answer every open one that merges itself, and
 * hear every goal's, asked in one call. With no `origin` there is no forge to ask, and each
 * trak that merges itself is merged here instead. A merged pull request whose merge commit the forge does not yet
 * name is asked again next tick, since the close has nothing to carry.
 */
const answerFromForge = (memory: Ref.Ref<Memory>, asking: readonly Asking[]) =>
  Effect.gen(function* () {
    const listing = yield* (yield* Forge).listing(asking.map((a) => a.branch))
    if (listing._tag === "Unavailable") {
      return yield* Effect.logWarning(`forge sweep: could not ask the forge: ${listing.why}`)
    }
    if (listing._tag === "NoOrigin") {
      for (const a of asking) {
        if ("trak" in a && stillMergingLocally(a.trak)) yield* mergeLocally(a.trak)
      }
      return
    }
    for (const a of asking) {
      const entry = listing.entries.find((e) => e.branch === a.branch)
      // No entry is a branch the forge was not heard on, which says nothing about it.
      if (entry === undefined) continue
      if ("trak" in a) yield* answer(memory, a.trak, a.branch, entry.pull)
      else if (entry.pull !== undefined) yield* hearGoal(memory, a.goal, a.branch, entry.pull)
    }
  })

/**
 * One pass: archive each goal's trak whose branch has landed — on the trak's own log, or
 * as a merged pull request on the forge — merge or send back each trak that merges itself,
 * and tell each goal awaiting its merge what the forge says of its pull request.
 *
 * `StoreFailed` escapes, on `Conditions.sweep`'s argument: a disk that will not list its
 * traks is not a tick to skip quietly.
 */
export const forgeSweep = (memory: Ref.Ref<Memory>) =>
  Effect.gen(function* () {
    const traks = yield* watchedTraks
    // One no longer watched takes its memory with it.
    const goals = yield* awaitingGoals
    const ids = new Set<Pulled>([...traks.map((t) => t.id), ...goals.map((g) => g.id)])
    yield* Ref.update(memory, (m) => ({
      heldOn: onlyFor(m.heldOn, ids),
      refusals: onlyFor(m.refusals, ids),
      retrying: false,
    }))
    // A landing the log already holds needs no forge: the close carries its sha. A trak
    // outside a goal that landed has nothing left for the forge to merge.
    for (const trak of traks) {
      if (trak.landed !== undefined && trak.goal !== undefined && archivable(trak)) {
        yield* archive(trak)
      }
    }
    const asking: readonly Asking[] = [
      ...traks.flatMap((t) =>
        t.landed !== undefined || t.worktree === undefined
          ? []
          : [{ trak: t, branch: t.worktree.branch }],
      ),
      ...goals.flatMap((g) => {
        const branch = goalBranchOf(g)
        return branch === undefined ? [] : [{ goal: g, branch }]
      }),
    ]
    for (const run of inRuns(asking, PULL_REQUEST_BRANCH_LIMIT)) yield* answerFromForge(memory, run)
  })

/**
 * One pass, counted once it has finished, and the passes after it for as long as each leaves a
 * refused merge to try again.
 *
 * **Those are one engine action, the wait between them included.** The count of refusals is only
 * in memory, and a person is told nothing until it reaches `MERGE_REFUSALS`: an engine stopped
 * after each second pass would be refused once per boot, for ever. The hold begins before the
 * pass is counted, since the count is what lets a host stop the engine, and ends with the first
 * pass that has nothing to try again, so a pull request that has gone back to waiting holds
 * nothing.
 */
export const forgePass = (
  memory: Ref.Ref<Memory>,
  every: Duration.DurationInput,
): Effect.Effect<
  void,
  never,
  Effect.Effect.Context<ReturnType<typeof forgeSweep>> | BootPasses | EngineActions | StartReads
> =>
  Effect.gen(function* () {
    yield* Effect.ensuring(forgeSweep(memory), (yield* StartReads).passed("forge"))
    const finished = (yield* BootPasses).finished("forge")
    if (!(yield* Ref.get(memory)).retrying) return yield* finished
    const again = Effect.delay(forgePass(memory, every), every)
    return yield* asEngineAction(Effect.zipRight(finished, again))
  }).pipe(Effect.catchAll((e) => Effect.logWarning(`forge sweep: a sweep failed: ${e.reason}`)))

/**
 * Fork the sweep on the engine's own interval — the one line `serve.ts` calls. The first
 * pass runs at once, so a merge that happened while the engine was down is heard at boot.
 * Under an external store it runs on the one engine copy holding its job, so a trak is never
 * archived twice. A tick that cannot list the store is logged and the next one tries again.
 */
export const startForgeSweep = Effect.flatMap(sweepMemory, (memory) =>
  Effect.forkScoped(
    heldJob(
      "forge",
      Effect.asVoid(
        Effect.repeat(forgePass(memory, ENGINE_ASKED_EVERY), Schedule.spaced(ENGINE_ASKED_EVERY)),
      ),
    ),
  ),
).pipe(Effect.asVoid)
