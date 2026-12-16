import { Context, type Effect } from "effect"
import type { UnitSources } from "../../library/logic/units.js"
import type { TrakId } from "../domain/trak.js"
import type { Event } from "../domain/event.js"

/** Where a checkout's own unit files live, relative to it — `IGNORED_PATHS` keeps both out. */
export const SHIMS_DIR = ".orkestra/.shims"
export const UNITS_DIR = ".orkestra/.units"

/**
 * The file `BASH_ENV` names for every turn and check in the checkout. Sourced by bash
 * before the command, it puts the shim directory first on PATH, then every directory a
 * passed job named in its `PATH_VARIABLE` file, whatever a profile or a snapshot left.
 */
export const PATH_FILE = `${UNITS_DIR}/path.sh`

/**
 * The variable a unit's own script and `setup.sh` run with, naming what is running. A
 * shim that finds it set runs the real program at once: a unit calling its own trigger, or
 * one of a unit it needs, would otherwise wait on itself or on a slot it holds.
 */
export const UNIT_VARIABLE = "ORKESTRA_UNIT"

/**
 * The variable a job runs with, naming `<checkout>/UNITS_DIR/<job>/path`, emptied before
 * each run. The job appends the directories it installed into, one per line, a relative
 * one taken against the checkout. Once the job passed, every shim searches them after a
 * tool's own directory, and `PATH_FILE` puts them directly after the shim directory.
 */
export const PATH_VARIABLE = "ORKESTRA_PATH"

/** One checkout's units, as the work that runs there asks for them. */
export interface UnitCheckout {
  readonly trak: TrakId
  readonly cwd: string
  readonly sources: UnitSources
  /** The units the trak's log says passed in this checkout, which are not run again. */
  readonly passed: ReadonlySet<string>
  /**
   * Append one of `UnitStarted`, `UnitPassed`, `UnitFailed` or `CheckoutRemade` to the
   * trak's log.
   */
  readonly report: (event: Event) => Effect.Effect<void>
}

/** How a request for a unit landed. */
export type UnitAsked = "queued" | "unknown" | "notPrepared"

/**
 * A trak checkout's units — its jobs, processes and tools — getting ready beside the work,
 * in this engine's memory.
 *
 * **At most two run at once in one checkout**, in queue order, each only once everything
 * it `needs:` is ready. Warm units join the back of the queue when the checkout is
 * prepared. A unit a shim asks for, with what it needs, goes to the front, so a command
 * waits behind nothing it did not call. Where no engine listens for a shim's request,
 * every unit joins the queue at once, warm ones first, and a shim only waits.
 *
 * Each unit's standing is written under `<checkout>/.orkestra/.units/<name>/` — `status`,
 * and `output` once it ends — which is what a shim reads while it waits. A unit's script
 * runs with `UNIT_VARIABLE` set.
 */
export interface UnitsShape {
  /**
   * Make the checkout's shims and status files, and queue its warm units — every unit,
   * where nothing listens. Nothing where this engine already holds the checkout, so it is
   * asked before every piece of work there; a unit the log says passed is not run again.
   * **A checkout with no `UNITS_DIR` was made again** since those units passed, since
   * nothing carries that directory across: `prepare` reports `CheckoutRemade` and runs
   * every unit afresh.
   */
  readonly prepare: (checkout: UnitCheckout) => Effect.Effect<void>
  /**
   * Move `name`, and every unit it needs that is not ready, to the front of the checkout's
   * queue. A unit that failed is queued again. Answers once its status file says queued.
   */
  readonly request: (trak: TrakId, name: string) => Effect.Effect<UnitAsked>
  /**
   * What a turn in the checkout at `cwd` finds first on PATH, in order: the shim
   * directory, then every directory a job that passed there named — `PATH_FILE`'s order,
   * read from the checkout as it stands.
   */
  readonly firstOnPath: (cwd: string) => Effect.Effect<readonly string[]>
  /** End every unit this engine runs for the trak, and forget its checkout. */
  readonly stop: (trak: TrakId) => Effect.Effect<void>
}

export class Units extends Context.Tag("workflow/Units")<Units, UnitsShape>() {}
