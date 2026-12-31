// port: the engine process's memory now, and before and after each recent stage of preparing
// a turn, for a host that has to say what raised it.
//
// Optional: every helper here runs its work as it is where no `StageMemory` is in the
// context, which is what an offline demo and most tests have. Engine memory and nothing
// durable — how long a stage took goes on the trak's log through `Preparation`, and no
// reading does.
//
// **A reading is of the whole process, never of one trak or one stage.** Stages nest and
// overlap, and several traks prepare at once, so a rise during one stage may belong to
// another. `startedAt` and `ms` are what show which stages were running together.

import { Cause, Context, Effect, Exit, Option } from "effect"

/** One reading of this process's memory, in bytes. A figure that could not be read is absent. */
export interface MemoryReading {
  /** `RssAnon` in `/proc/self/status`: resident memory no file backs. Absent off Linux. */
  readonly privateRss?: number
  /** The rest are `process.memoryUsage()`'s. */
  readonly rss?: number
  readonly heapUsed?: number
  readonly heapTotal?: number
  readonly external?: number
  readonly arrayBuffers?: number
}

/**
 * How a stage's work ended. A setup script that exits non-zero is `done`: the engine ran it
 * and holds its answer, which the trak's log records.
 */
export type StageOutcome = "done" | "failed" | "interrupted"

/** One stage that ended. */
export interface StageReading {
  /**
   * One more than the entry's before it, in the order stages end, from 1 at each boot. A
   * reader that finds a gap after the last one it saw missed the entries between.
   */
  readonly seq: number
  readonly trak: string
  /** A `PreparingPhase` tag, `HOST_GIT`, a `SeedStage`, a `TurnStage`, or a host's own name. */
  readonly stage: string
  /** Epoch milliseconds. */
  readonly startedAt: number
  readonly ms: number
  readonly outcome: StageOutcome
  readonly before: MemoryReading
  readonly after: MemoryReading
}

/** Ends a begun stage. Only the first call counts. */
export type EndStage = (outcome: StageOutcome) => Effect.Effect<void>

export interface StageMemoryShape {
  /** The memory now, by the definition every stage's readings have. */
  readonly now: Effect.Effect<MemoryReading>
  /**
   * The most recent stages that ended, oldest first, a few hundred at most. A stage still
   * running is not here, nor one a runner timed and reported after the fact, which has no
   * reading from its start.
   */
  readonly recent: Effect.Effect<readonly StageReading[]>
  /** Takes the reading a stage starts from. */
  readonly begin: (trak: string, stage: string) => Effect.Effect<EndStage>
}

export class StageMemory extends Context.Tag("vcs/StageMemory")<StageMemory, StageMemoryShape>() {}

const unmeasured: EndStage = () => Effect.void

/** `begin` through the service where one is held, and nothing where none is. */
export const beginWith =
  (held: Option.Option<StageMemoryShape>): StageMemoryShape["begin"] =>
  (trak, stage) =>
    Option.isNone(held) ? Effect.succeed(unmeasured) : held.value.begin(trak, stage)

/** The outcome work that ended in `exit` had. */
export const outcomeOf = (exit: Exit.Exit<unknown, unknown>): StageOutcome =>
  Exit.isSuccess(exit) ? "done" : Cause.isInterruptedOnly(exit.cause) ? "interrupted" : "failed"

/** `work` as one stage of `trak`, however it ends. */
export const measured = <A, E, R>(
  trak: string,
  stage: string,
  work: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> =>
  Effect.flatMap(Effect.serviceOption(StageMemory), (held) =>
    Option.isNone(held)
      ? work
      : Effect.acquireUseRelease(
          held.value.begin(trak, stage),
          () => work,
          (end, exit) => end(outcomeOf(exit)),
        ),
  )

/**
 * A stage that ends inside `work`, where `work` runs the effect it is handed. Work that
 * ends without running it never reached that point, so the stage failed.
 */
export const measuredUntil = <A, E, R>(
  trak: string,
  stage: string,
  work: (reached: Effect.Effect<void>) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> =>
  Effect.flatMap(Effect.serviceOption(StageMemory), (held) =>
    Option.isNone(held)
      ? work(Effect.void)
      : Effect.acquireUseRelease(
          held.value.begin(trak, stage),
          (end) => work(end("done")),
          (end, exit) => end(Exit.isSuccess(exit) ? "failed" : outcomeOf(exit)),
        ),
  )
