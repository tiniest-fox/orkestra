// port: which preparation each trak is in now, and how long each one took.
//
// Preparations nest and overlap: a rebuild makes a sandbox, then seeds it, then runs the
// setup script, and a setup running in the background goes on while a turn's files are
// copied. So each is entered for the length of the work it names, and the trak is in the
// newest one still running. Which one is running is engine memory: a restart forgets them
// all, and the work that resumes enters its own again.
//
// **How long each one took goes on the trak's log**, as one `StageTime` per phase that
// makes a checkout, written as the phase ends or moves on — `Creating` or `Resuming`, then
// `Seeding`, or `Checkout`, and `Rebuilding` around a rebuild's. So does a stage no phase
// names, which its caller times and hands to `stageEnded`: the host's git work before a
// sandbox is asked about, each stage a runner's verb reported during a preparation, and
// each stage of a command run in a sandbox, which its caller records with verb `exec`.
// The times are observations and move nothing.

import { Clock, Context, Effect, Exit, Option, Scope } from "effect"
import type { PreparingPhase, StageTime } from "../types/preparing.js"
import { measured } from "./stage-memory.js"

/** Moves a preparation `enter` entered on — a copy's count. */
export type MovePhase = (phase: PreparingPhase) => Effect.Effect<void>

/** Writes one ended stage to the trak's log. A failure is the recorder's to log, never the work's. */
export type StageRecorder = (trak: string, stage: StageTime) => Effect.Effect<void>

export interface PreparationShape {
  /** `trak` at `phase` until the scope closes, however it closes. */
  readonly enter: (
    trak: string,
    phase: PreparingPhase,
  ) => Effect.Effect<MovePhase, never, Scope.Scope>
  /** The newest preparation of `trak` still running, or `undefined` where none is. */
  readonly of: (trak: string) => Effect.Effect<PreparingPhase | undefined>
  /**
   * A stage that no phase names ended, timed by its caller. A caller running a command in
   * a sandbox records that command's stages here with verb `exec`.
   */
  readonly stageEnded: StageRecorder
  /**
   * What writes each ended stage to the log, handed once at boot because the store is
   * built over the layers built over this one. Until then a stage is timed and dropped.
   */
  readonly timesTo: (record: StageRecorder) => Effect.Effect<void>
}

export class Preparation extends Context.Tag("vcs/Preparation")<Preparation, PreparationShape>() {}

/** `work` with the trak at a preparation for its length, handed a way to move it on. */
export type During = <A, E, R>(
  trak: string,
  phase: PreparingPhase,
  work: (move: MovePhase) => Effect.Effect<A, E, R>,
) => Effect.Effect<A, E, R>

/**
 * `During` through the service where one is held, and the work as it is where none is — a
 * layer set that shows a person nothing, such as a test's or an offline demo's. A scope of
 * its own, so `work` keeps whatever scope it is run in.
 */
export const duringWith =
  (held: Option.Option<PreparationShape>): During =>
  (trak, phase, work) =>
    Option.isNone(held)
      ? work(() => Effect.void)
      : Effect.acquireUseRelease(
          Scope.make(),
          (scope) => Effect.flatMap(Scope.extend(held.value.enter(trak, phase), scope), work),
          (scope, exit) => Scope.close(scope, exit),
        )

/** `stageEnded` through the service where one is held, and nothing where none is. */
export const stagesWith =
  (held: Option.Option<PreparationShape>): StageRecorder =>
  (trak, stage) =>
    Option.isNone(held) ? Effect.void : held.value.stageEnded(trak, stage)

/**
 * `work`, with how long it took handed to `record` as `stage` however it ends, and listed in
 * `StageMemory` where the caller's context has one.
 */
export const timed = <A, E, R>(
  record: StageRecorder,
  trak: string,
  stage: string,
  work: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> =>
  Effect.flatMap(Clock.currentTimeMillis, (from) =>
    Effect.onExit(measured(trak, stage, work), (exit) =>
      Effect.flatMap(Clock.currentTimeMillis, (to) =>
        record(trak, {
          stage,
          // A wall clock set back mid-stage would otherwise read as a negative time.
          ms: Math.max(0, to - from),
          ...(Exit.isFailure(exit) ? { failed: true } : {}),
        }),
      ),
    ),
  )
