import { Context, type Effect } from "effect"
import type { Event } from "../domain/event.js"
import type { Trak, TrakId } from "../domain/trak.js"
import type { StoreFailed, StoreUndecodable } from "./store-errors.js"

/** A trak that is not put away, with the log it was replayed from. */
export interface Live {
  readonly trak: Trak
  readonly events: readonly Event[]
}

/** The engine's own checks whose first pass is part of the start. */
export type StartPass = "conversations" | "conditions" | "forge" | "goals"

/**
 * One read of each log, shared by everything that asks where a trak stands while the engine
 * starts: from the boot until the first pass of each `StartPass` has ended, or until a time
 * limit, since a pass may never run here. Outside a start every read goes to the store.
 *
 * **It decides only whether there is work.** Code that then acts reads the log again under
 * its permit.
 *
 * **Whatever learns that a log moved drops its read**: the publishing store for each append
 * and remove this engine makes, and under an external store the store's own news for another
 * copy's.
 */
export interface StartReadsShape {
  /** The start has begun: reads are kept from now. */
  readonly begin: Effect.Effect<void>
  /**
   * What `load` answers for `id`, `undefined` being a trak that is put away. While the engine
   * starts, readers that ask together share one `load`, and later ones its answer. A failure
   * is not kept, and a `load` that was interrupted is run again by whoever waited on it.
   */
  readonly read: <R>(
    id: TrakId,
    load: Effect.Effect<Live | undefined, StoreFailed | StoreUndecodable, R>,
  ) => Effect.Effect<Live | undefined, StoreFailed | StoreUndecodable, R>
  /** The trak's log moved, or the trak is gone. A read still in flight is not kept either. */
  readonly drop: (id: TrakId) => Effect.Effect<void>
  /** The first pass of `pass` has ended, however it ended. The last of them ends the start. */
  readonly passed: (pass: StartPass) => Effect.Effect<void>
  /** End the start: let go of every read, and keep none from now. */
  readonly release: Effect.Effect<void>
  /** Waits for the start to end. */
  readonly ended: Effect.Effect<void>
  /** The engine has begun to answer requests, which may be before or after the start ends. */
  readonly answering: Effect.Effect<void>
  /** Waits for `answering`: what the boot and the first list should not share the process with. */
  readonly answered: Effect.Effect<void>
}

export class StartReads extends Context.Tag("workflow/StartReads")<StartReads, StartReadsShape>() {}
