import { Context, type Effect, type Either } from "effect"
import type { GitFailed } from "../../vcs/types/errors.js"
import type { TrakId } from "../domain/trak.js"

/** How a seed ended: the checkout stands, or the git failure that stopped it. */
export type SeedOutcome = Either.Either<void, GitFailed>

/**
 * A new sandbox's seed running in the background, per trak, in this engine's memory — the
 * trak branch cloned into the sandbox beside the trak's first turn.
 *
 * A run outlives the drive that started it, and the log says only that it started and how
 * it ended. So a trak whose log says the seed is running and whose run is not here is one
 * whose run was stopped, or one an engine was running it for when it went, and the next work
 * in the checkout starts it again — a seed asks before it acts, so a second run over a
 * checkout the first made changes nothing.
 *
 * **A run belongs to the copy that drives the trak**, and is stopped where a setup run is —
 * see `Setups`.
 */
export interface SeedsShape {
  /**
   * Fork `run` for this trak, outliving the caller, in place of a run here that has
   * settled. Nothing where one here has not: two never run at once. `run` reports its
   * outcome through `settle`. **It appends with the caller's lease fence**, so one started
   * by a drive is refused once another copy takes the trak, and one a press started
   * appends with none. `gated` is what `gated` answers for this run.
   */
  readonly start: (id: TrakId, run: Effect.Effect<void>, gated: boolean) => Effect.Effect<void>
  /** Whether a run was started here for this trak, settled or not. */
  readonly started: (id: TrakId) => Effect.Effect<boolean>
  /** Whether a run is going here for this trak, until everything it does has ended. */
  readonly running: (id: TrakId) => Effect.Effect<boolean>
  /**
   * Whether a turn may start beside this trak's run here, its calls held on the status file.
   * `false` where the file could not be cleared before the run started, so a `passed` in it
   * may be an earlier run's. Kept with the run, because a turn stopped and restarted beside
   * the same run meets the same file.
   */
  readonly gated: (id: TrakId) => Effect.Effect<boolean>
  /**
   * Hand the run's outcome to everything waiting on it, and say whether any waiter
   * `reports` — a waiter that turns a failure into the trak's `SeedFailed`, which the run
   * then leaves to it.
   */
  readonly settle: (id: TrakId, outcome: SeedOutcome) => Effect.Effect<boolean>
  /**
   * Wait for the trak's run here, and its outcome: at once where it has settled,
   * `undefined` where none was started here. See `settle` for `reports`.
   */
  readonly outcome: (id: TrakId, reports: boolean) => Effect.Effect<SeedOutcome | undefined>
  /**
   * End this engine's run for the trak, if it has one, and forget it: nothing after it
   * runs, so a stopped run writes nothing more. Returns once the run has ended. Anything
   * still waiting on its outcome is interrupted rather than answered.
   */
  readonly stop: (id: TrakId) => Effect.Effect<void>
}

export class Seeds extends Context.Tag("workflow/Seeds")<Seeds, SeedsShape>() {}
