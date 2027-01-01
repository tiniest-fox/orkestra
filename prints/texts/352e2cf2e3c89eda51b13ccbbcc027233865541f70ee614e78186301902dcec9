// The rest report: what holds this engine awake, whether it waits on GitHub, and when a timed
// wait next falls due. A host reads it to decide whether to stop an idle project's engine;
// nothing here stops one.
//
// **It decides no rule of its own.** What a wait is comes from `foundWait`, what the forge
// sweep watches and what a goal has still to file from `domain/owed.ts` and `domain/goal.ts`,
// and what is moving from the memory of whatever moves it — so an actor and this report
// cannot disagree about whether there is work.
//
// **It reads and nothing else**: it asks no script and no forge, wakes no sandbox, and leaves
// the log of an idle or put-away trak shut, off what `Idle` and `Archive` keep of each.
//
// **"I could not tell" is never "at rest".** `StoreFailed` escapes, and the request fails. A
// log this build cannot decode is left out, as the sweeps leave it out: no actor can work on it.
//
// What waits on a person — a gate, a question, a failure, a condition that gave up, a turn an
// engine's death cut off — is in none of the answers.

import { Clock, Effect, HashMap, Option } from "effect"
import type { AwakeDto, RestDto } from "@orkestra/shared/dto/host-engine"
import { engineCondition } from "../library/types/check.js"
import type { Library } from "../library/types/library.js"
import { Preparation } from "../vcs/ports/preparation.js"
import {
  awaitsPull,
  type Goal,
  type GoalEvent,
  handOffsUnfiled,
  outcomeUnfiled,
  owesTurn,
  replayGoal,
  subgoalOutcome,
  subgoalUnfiled,
} from "../workflow/domain/goal.js"
import { type Owed, owedOf } from "../workflow/domain/owed.js"
import type { GoalId, TrakId } from "../workflow/domain/trak.js"
import { Archive } from "../workflow/ports/archive.js"
import { GoalStore } from "../workflow/ports/goal-store.js"
import { HostedProcesses } from "../workflow/ports/hosted-processes.js"
import { Idle } from "../workflow/ports/idle.js"
import { standingHold } from "../workflow/ports/boot-hold.js"
import { libraryNow } from "../workflow/ports/project-files.js"
import { Runs } from "../workflow/ports/runs.js"
import { SeamStatuses } from "../workflow/ports/seam-status.js"
import { Seeds } from "../workflow/ports/seeds.js"
import { Setups } from "../workflow/ports/setups.js"
import type { Live } from "../workflow/ports/start-reads.js"
import { Store } from "../workflow/ports/store.js"
import type { StoreUndecodable } from "../workflow/ports/store-errors.js"
import { Units } from "../workflow/ports/units.js"
import { liveTrak } from "./archive.js"
import { BootPasses } from "./boot-passes.js"
import { ComposerDrives } from "./composer-drives.js"
import { foundWait } from "./conditions.js"
import { Deploys } from "./deploys.js"
import { Drives } from "./drive.js"
import { EngineActions } from "./engine-actions.js"
import { GoalDrives } from "./goal-drives.js"
import { HostGit } from "./host-git.js"

/** What one trak or goal adds to the report. */
interface Part {
  readonly awake: readonly AwakeDto[]
  readonly github: boolean
  /** The instant a timed wait is on, still to come. */
  readonly due?: number
}

const NOTHING: Part = { awake: [], github: false }

const leftOut = (e: StoreUndecodable) =>
  Effect.as(Effect.logWarning(`rest report: left out: ${e.reason}`), undefined)

/** Whether any of `asks` answers yes, asked in order and no further than the first that does. */
const anyOf = <E, R>(asks: readonly Effect.Effect<boolean, E, R>[]) =>
  Effect.exists(asks, (ask) => ask)

/**
 * Whether anything this process runs for the trak is going: a drive or an ask, and the work
 * that outlives one — setup, a seed, a unit, a sandbox being made ready, an action crossing
 * into it, a deploy script. A queued unit is not asked about: what it waits for is.
 */
const movingHere = (id: TrakId) =>
  Effect.gen(function* () {
    const units = yield* Effect.serviceOption(Units)
    const preparation = yield* Effect.serviceOption(Preparation)
    const seam = yield* Effect.serviceOption(SeamStatuses)
    return yield* anyOf([
      (yield* Drives).engaged(id),
      (yield* Setups).running(id),
      (yield* Seeds).running(id),
      (yield* Deploys).running(id),
      Option.isNone(units)
        ? Effect.succeed(false)
        : Effect.map(units.value.standings(id), (all) =>
            [...(all?.values() ?? [])].includes("running"),
          ),
      Option.isNone(preparation)
        ? Effect.succeed(false)
        : Effect.map(preparation.value.of(id), (phase) => phase !== undefined),
      Option.isNone(seam)
        ? Effect.succeed(false)
        : Effect.map(seam.value.of(id), (status) => status !== undefined),
    ])
  })

/**
 * Whether the run record says something runs for the trak that nothing here drives: a holder
 * still alive, or a turn detached in its sandbox that is still to be rejoined. A turn cut off
 * on this machine stays on the record until a person resumes it, so a turn alone says
 * nothing; and a detached one on a trak that has failed is its person's Resume to rejoin.
 */
const recorded = (id: TrakId, owed: Owed) =>
  Effect.gen(function* () {
    const runs = yield* Runs
    if ((yield* runs.holder(id)) !== undefined) return true
    return owed.underway && (yield* runs.inFlight(id))?.rejoin !== undefined
  })

/** What the trak's wait asks of the engine, by the sweep's own reading of it. */
const waitPart = (lib: Library, live: Live, now: number): Part => {
  const found = foundWait(lib, live.trak, live.events, HashMap.empty())
  if (found === undefined) return NOTHING
  if (found._tag === "Timed") {
    return now >= found.until
      ? { awake: ["time"], github: false }
      : { awake: [], github: false, due: found.until }
  }
  return engineCondition(found.wait.name) === undefined
    ? { awake: ["condition"], github: false }
    : { awake: [], github: true }
}

/** What is known of a trak: what its log owes, and the log itself where it had to be opened. */
const knownOf = (id: TrakId, moving: boolean, now: number) =>
  Effect.gen(function* () {
    const archive = yield* Archive
    const idle = yield* Idle
    const putAway = yield* archive.owed(id)
    if (putAway !== undefined) return { owed: putAway, live: undefined }
    // The caller's to ask before `idleAt`: a trak something drives is never idle.
    if (!moving && (yield* idle.idleAt(id, now))) {
      const owed = yield* idle.owed(id)
      if (owed !== undefined) return { owed, live: undefined }
    }
    const live = yield* liveTrak(id)
    if (live !== undefined) return { owed: owedOf(live.trak, live.events), live }
    // Put away, as the read has just learned.
    const learned = yield* archive.owed(id)
    return learned === undefined ? undefined : { owed: learned, live: undefined }
  }).pipe(Effect.catchTag("StoreUndecodable", leftOut))

/** One trak: what it adds to the report, and what its goal compares its own log with. */
const readTrak = (id: TrakId, lib: Library, now: number) =>
  Effect.gen(function* () {
    const moving = yield* movingHere(id)
    const known = yield* knownOf(id, moving, now)
    const conversing =
      known?.owed.conversation === true || (yield* (yield* ComposerDrives).running(id))
    const running = moving || (known !== undefined && (yield* recorded(id, known.owed)))
    const wait = known?.live === undefined ? NOTHING : waitPart(lib, known.live, now)
    const part: Part = {
      ...wait,
      awake: [
        ...wait.awake,
        ...(running ? (["trak"] as const) : []),
        ...(conversing ? (["composer"] as const) : []),
        ...(known?.owed.proposal === true ? (["goal-owed"] as const) : []),
      ],
      github: wait.github || known?.owed.watched === true,
    }
    return { part, owed: known?.owed }
  })

/** Every goal with its log. One this build cannot decode is left out. */
const readGoals = Effect.gen(function* () {
  const goals = yield* GoalStore
  const found = new Map<GoalId, { readonly goal: Goal; readonly log: readonly GoalEvent[] }>()
  for (const id of yield* goals.list()) {
    const log = yield* goals.events(id).pipe(Effect.catchTag("StoreUndecodable", leftOut))
    const goal = log === undefined ? undefined : replayGoal(id, log)
    if (log !== undefined && goal !== undefined) found.set(id, { goal, log })
  }
  return found
})

/**
 * Whether `reconcileGoals` would act on the goal: a turn to run, or something one of its
 * traks or sub-goals came to that is not on its log.
 */
const goalActedOn = (
  goal: Goal,
  owedBy: ReadonlyMap<TrakId, Owed>,
  logs: ReadonlyMap<GoalId, { readonly log: readonly GoalEvent[] }>,
): boolean =>
  owesTurn(goal) ||
  goal.traks.some(({ id }) => {
    const owed = owedBy.get(id)
    return (
      owed !== undefined &&
      (outcomeUnfiled(goal, id, owed.outcome) ||
        handOffsUnfiled(goal, id, owed.handOffs).length > 0)
    )
  }) ||
  goal.subgoals.some(({ id }) => {
    const sub = logs.get(id)
    return sub !== undefined && subgoalUnfiled(goal, id, subgoalOutcome(id, sub.log))
  })

const goalParts = (owedBy: ReadonlyMap<TrakId, Owed>) =>
  Effect.gen(function* () {
    const drives = yield* GoalDrives
    const goals = yield* readGoals
    return yield* Effect.forEach(goals, ([id, { goal }]) =>
      Effect.map(drives.running(id), (running): Part => ({
        awake: [
          ...(running ? (["goal"] as const) : []),
          ...(goalActedOn(goal, owedBy, goals) ? (["goal-owed"] as const) : []),
        ],
        github: awaitsPull(goal),
      })),
    )
  })

/**
 * Whether the engine is doing something no drive carries. **`EngineActions` is asked first**:
 * a merge counts the update it starts in `HostGit` before it lets go of its own count, so the
 * other order could ask each in the moment it does not hold.
 */
const actingOutsideDrives = Effect.gen(function* () {
  return yield* anyOf([(yield* EngineActions).going, (yield* HostGit).busy])
})

/** The report, now. */
export const restReport = Effect.gen(function* () {
  const now = yield* Clock.currentTimeMillis
  const lib = yield* yield* libraryNow
  // Before the logs: a pass that finishes during the read has acted on what the read saw.
  const passes = yield* (yield* BootPasses).counts
  const held = (yield* standingHold) !== undefined
  // Asked again after the logs. An action can stop a goal's turn the logs were about to be read
  // with, or end and start a drive on a trak already read, so either ask alone could miss it.
  const actingBefore = yield* actingOutsideDrives
  const owedBy = new Map<TrakId, Owed>()
  const parts: Part[] = []
  for (const id of yield* (yield* Store).list()) {
    const { part, owed } = yield* readTrak(id, lib, now)
    parts.push(part)
    if (owed !== undefined) owedBy.set(id, owed)
  }
  parts.push(...(yield* goalParts(owedBy)))
  // Held work waits on nothing else in the report, so the hold answers for it.
  const settled = !held && Object.values(passes).every((count) => count > 0)
  const awake = new Set<AwakeDto>([
    ...(settled ? [] : (["boot"] as const)),
    ...(actingBefore || (yield* actingOutsideDrives) ? (["action"] as const) : []),
    ...((yield* (yield* HostedProcesses).anyUp) ? (["process"] as const) : []),
    ...parts.flatMap((part) => part.awake),
  ])
  const instants = parts.flatMap((part) => (part.due === undefined ? [] : [part.due]))
  const report: RestDto = {
    awake: [...awake],
    github: { waits: parts.some((part) => part.github), passes: passes.forge },
    ...(instants.length === 0 ? {} : { due: Math.min(...instants) }),
  }
  return report
})
