// What the log says of a trak's work as its checkout is taken away — the answer an
// archive or a drop under a runner falls back on when the last fetch out of the sandbox
// fails. Pure: the runtime reads the log and asks the forge, and the git adapter holds
// this answer against this machine's copy of the branch.

import { type CommitSha, KeptWork } from "../../vcs/index.js"
import type { Event } from "./event.js"
import type { History } from "./replay.js"
import type { Trak } from "./trak.js"

/**
 * Whether an event records something run in the trak's checkout — something that may
 * have written there after the last commit. A record over every tag, so an event added
 * later has to be placed here before anything compiles; `true` is the side that keeps a
 * sandbox, so it is the answer where in doubt.
 */
const RAN_IN_CHECKOUT: Readonly<Record<Event["_tag"], boolean>> = {
  TrakCreated: false,
  ComposerReturned: true,
  AgentReturned: true,
  ServerRequested: true,
  HumanActed: false,
  ChecksPassed: true,
  CheckFailed: true,
  ChecksCancelled: true,
  EffectsRan: true,
  EffectFailed: true,
  ConditionsMet: false,
  ConditionsUnmet: false,
  WaitSkipped: false,
  WorktreeReady: false,
  WorktreeFailed: false,
  // Setup writes what the repository ignores, as it did when it ran before `WorktreeReady`.
  SetupStarted: false,
  SetupPassed: false,
  // A unit writes what the repository ignores, as setup does.
  UnitStarted: false,
  UnitPassed: false,
  UnitSkipped: false,
  UnitFailed: false,
  CheckoutRemade: false,
  StageTimed: false,
  // The seed writes the checkout itself, before any work in it.
  SeedStarted: false,
  SeedPassed: false,
  // Ends a turn only where it names one — see `ranAfter`.
  SetupFailed: false,
  SeedFailed: false,
  MergeFailed: false,
  Conflicted: false,
  StepRefused: false,
  WorkCommitted: false,
  WorktreeRemoved: false,
  TurnFailed: true,
  // Each ends a turn only where it names one — see `ranAfter`.
  Restarted: false,
  // Runs nothing: the discard before it puts the checkout back to its last commit.
  Recomposed: false,
  // Runs nothing, for `Recomposed`'s reason: the discard came first.
  ModelSwitched: false,
  StopRequested: false,
  Stopped: false,
  FilingAsked: false,
  ModeChanged: false,
  HoldChanged: false,
  NoteChanged: false,
  SkipChecksChanged: false,
  AutoMergeChanged: false,
  MergeMethodPicked: false,
  OwnerChanged: false,
  ShareChanged: false,
  MessageWaiting: false,
  MessageDelivered: true,
  // The composer's conversation reads the checkout and never writes it.
  ComposerAsked: false,
  ComposerConversed: false,
  MidStepProposed: false,
  // Ends a turn only where it stops one, which the take-over's own close accounts for.
  MidStepApproved: false,
  HandOffProposed: false,
  HandOffDecided: false,
  ChildrenSpawned: false,
  HandedOff: false,
  GoalOpened: false,
  Retitled: false,
  // A child merged into this checkout, and the fetch after it may have failed.
  ChildLanded: true,
  ChildRefiled: false,
  ChildrenJoined: true,
  Abandoned: false,
  Closed: false,
  Merged: false,
  WorkMerged: false,
  ChangesDropped: false,
  Reentered: false,
  AutoMergeStopped: false,
  AutoMergeHeld: false,
}

/**
 * Whether `event` ran something in the checkout. A restart, a stop, or a failed setup or
 * seed that names a step or a session ends a turn that wrote no ending of its own, and that
 * turn may have written — one a gate held included, since no gate holds everything a turn
 * runs. See `droppedAtLastCommit` for the one reader that goes past a failed seed.
 */
const ranAfter = (event: Event): boolean =>
  event._tag === "Restarted" ||
  event._tag === "StopRequested" ||
  event._tag === "Stopped" ||
  event._tag === "SetupFailed" ||
  event._tag === "SeedFailed"
    ? event.step !== undefined || event.sessionId !== undefined
    : RAN_IN_CHECKOUT[event._tag]

/**
 * `Merged` where the branch went in — landed while a wait was pending, merged here, or,
 * as `merged` says, on the forge — and `atLastCommit` otherwise.
 */
export const keptWork = (trak: Trak, history: History, merged: boolean): KeptWork => {
  const closedMerged = trak.state._tag === "Closing" && trak.state.merged !== undefined
  return merged || closedMerged || trak.landed !== undefined
    ? KeptWork.Merged()
    : atLastCommit(trak, history)
}

/**
 * `At` the head the last `WorkCommitted` recorded — the base, where it recorded none —
 * unless something ran in the checkout after it, which is `Unsure` and names the first
 * such event.
 */
export const atLastCommit = (trak: Trak, history: History): KeptWork => {
  const worktree = trak.worktree
  if (worktree === undefined) return KeptWork.Unsure({ why: "the trak has no checkout" })
  const last = history.findLastIndex((event) => event._tag === "WorkCommitted")
  const since = history.slice(last + 1).find(ranAfter)
  if (since !== undefined) {
    const after = last < 0 ? "with nothing committed" : "after the last commit"
    return KeptWork.Unsure({ why: `${nameOf(since)} ran ${after}` })
  }
  return KeptWork.At({ head: lastCommitted(history) ?? worktree.base })
}

/** What a drop makes of the log: `atLastCommit`'s answer, and what it accepted losing for it. */
export interface DroppedWork {
  readonly kept: KeptWork
  /** The failed seed whose killed turn may have written files, where `kept` reads past one. */
  readonly mayLose: string | undefined
}

/**
 * `atLastCommit` for a drop whose checkout holds nothing to commit, because it has no git
 * repository or its sandbox is gone. **It reads past a `SeedFailed` that names a turn**, and
 * past nothing else that ran.
 *
 * **Not because that turn wrote nothing: it can have written.** The seed gate holds the
 * calls `SEED_HELD_TOOLS` in the Claude provider names, and these can write past it:
 *
 * - an MCP server the project or the person configured, as it starts and on each call;
 * - a hook of the person's own, which no other hook can hold;
 * - any call of a turn whose settings hold `disableAllHooks: true`, which has no gate;
 * - perhaps an artifact tool asked to save what it reads into a directory, which the gate
 *   does not hold and nobody has run beside one;
 * - on an older log or an older CLI, more: a call that outlasted the gate's wait, a skill's
 *   shell command, a language server, a scheduled job, a process or a log snapshot
 *   started through the engine's own tools, and any call of a retry whose status file kept
 *   an earlier run's `passed`.
 *
 * `SeedFailed` records none of that, so nothing here can tell a turn that wrote from one that
 * did not. The loss is accepted instead: a person asked for the drop. Where the checkout has
 * no repository, refusing leaves only a Rebuild, which discards the same files; where the
 * sandbox is gone, the files went with it. `mayLose` is for the drop to log.
 *
 * **Only for such a drop.** A checkout that cannot be reached may hold a repository with
 * real edits, since a seed can report a failure after its checkout stands, and a remake
 * nobody asked for has nobody to accept the loss. Both read `atLastCommit`.
 */
export const droppedAtLastCommit = (trak: Trak, history: History): DroppedWork => {
  const strict = atLastCommit(trak, history)
  const kept = atLastCommit(
    trak,
    history.filter((event) => event._tag !== "SeedFailed"),
  )
  return {
    kept,
    mayLose: kept._tag === "At" && strict._tag === "Unsure" ? strict.why : undefined,
  }
}

/** The head the last `WorkCommitted` recorded, or `undefined` where it recorded none or there is none. */
export const lastCommitted = (history: History): CommitSha | undefined => {
  const committed = history.findLast((event) => event._tag === "WorkCommitted")
  return committed?._tag === "WorkCommitted" ? committed.sha : undefined
}

/**
 * The newest commit any `WorkCommitted` recorded, or `undefined` where the log records no
 * commit of the trak's. **Not `lastCommitted`**: a later `WorkCommitted` with no sha does not
 * undo an earlier commit, and a drop that read it as nothing committed would lose that one.
 */
export const recordedCommit = (history: History): CommitSha | undefined =>
  history
    .flatMap((event) => (event._tag === "WorkCommitted" ? [event.sha] : []))
    .findLast((sha) => sha !== undefined)

/** An event that ran something, as a person reads it in a refusal. */
const nameOf = (event: Event): string => {
  const step = "step" in event && typeof event.step === "number" ? ` at step ${event.step}` : ""
  return `${event._tag}${step}`
}
