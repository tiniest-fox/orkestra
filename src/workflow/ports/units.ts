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

/**
 * Where `setup.sh` stands in a checkout, for a unit that `needs: [setup]`: it waits while
 * setup runs, starts once it passed, and fails with `output` where it failed. A project
 * with no `setup.sh` stands at passed.
 */
export type SetupStanding =
  | { readonly at: "running" }
  | { readonly at: "passed" }
  | { readonly at: "failed"; readonly output: string }

/** One checkout's units, as the work that runs there asks for them. */
export interface UnitCheckout {
  readonly trak: TrakId
  readonly cwd: string
  readonly sources: UnitSources
  /** The units the trak's log says passed in this checkout, which are not run again. */
  readonly passed: ReadonlySet<string>
  /**
   * Where setup stands as the log says. What `setupMoved` said since, for the same trak,
   * wins: it is this engine's own word and newer.
   */
  readonly setup: SetupStanding
  /**
   * Append one of `UnitStarted`, `UnitPassed`, `UnitFailed` or `CheckoutRemade` to the
   * trak's log.
   */
  readonly report: (event: Event) => Effect.Effect<void>
}

/**
 * Where a unit stands in a checkout this engine holds: `lazy` until something asks for it,
 * `queued` waiting for a slot or a need, `running`, then `passed` or `failed`.
 */
export type UnitStanding = "lazy" | "queued" | "running" | "passed" | "failed"

/** How a request for a unit landed. */
export type UnitAsked = "queued" | "unknown" | "notPrepared"

/**
 * A trak checkout's units — its jobs, processes and tools — getting ready beside the work,
 * in this engine's memory.
 *
 * **At most two run at once in one checkout**, in queue order, each only once everything
 * it `needs:` is ready — and setup passed, where it `needs: [setup]`. Warm units join the
 * back of the queue when the checkout is prepared, `priority` ones and what they need ahead
 * of the rest. A unit a shim asks for, with what it needs, goes to the front, ahead of those
 * too, so a command waits behind nothing it did not call. Where no engine listens for a shim's request,
 * every unit joins the queue at once, warm ones first, and a shim only waits.
 *
 * Each unit's standing is written under `<checkout>/.orkestra/.units/<name>/` — `status`,
 * and `output` once it ends — which is what a shim reads while it waits. A unit's script
 * runs with `UNIT_VARIABLE` set, and with `ORKESTRA_SANDBOX` saying where the checkout is.
 * A unit whose `place:` names the other place is not run, and its status reads passed.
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
   * Where each unit of the trak's checkout stands, by name, or `undefined` where this
   * engine holds no checkout for the trak. Only reads: nothing is queued, written or run.
   */
  readonly standings: (trak: TrakId) => Effect.Effect<ReadonlyMap<string, UnitStanding> | undefined>
  /**
   * What a turn in the checkout at `cwd` finds first on PATH, in order: the shim
   * directory, then every directory a job that passed there named — `PATH_FILE`'s order,
   * read from the checkout as it stands.
   */
  readonly firstOnPath: (cwd: string) => Effect.Effect<readonly string[]>
  /**
   * Where setup now stands in the trak's checkout, told by every route that runs it — held
   * even for a checkout not yet prepared, since setup can end first. A failure fails each
   * queued unit that needs setup, and what needs that unit. **A pass queues every unit
   * that failure failed again at once**, warm or not, so the checkout ends where a first
   * setup that passed would have left it.
   */
  readonly setupMoved: (trak: TrakId, setup: SetupStanding) => Effect.Effect<void>
  /** End every unit this engine runs for the trak, and forget its checkout and its setup. */
  readonly stop: (trak: TrakId) => Effect.Effect<void>
}

export class Units extends Context.Tag("workflow/Units")<Units, UnitsShape>() {}
