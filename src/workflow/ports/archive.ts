import { Context, type Effect } from "effect"
import type { Owed } from "../domain/owed.js"
import type { ArchivedFacts } from "../domain/summary.js"
import type { Trak, TrakId } from "../domain/trak.js"

/**
 * The traks that are put away — the ids `archived` answers true for — so a reader can
 * leave them out without opening their logs. Most of a repository's traks are here,
 * and none of them is waiting on anything or drawn as a row.
 *
 * **Filled before anything reads it and kept current by every append.** A start fills it from
 * the saved summaries (`Store.summaries`), and reads the log of each trak that has none still
 * of its log — `src/app/archive-fill.ts`. The publishing store then classifies what each
 * append leaves the trak as; under an external store, what follows the store's news does.
 * The set itself is in memory, and the logs are the authority: a summary is one trak's
 * entry, saved. A tail scan would be cheaper and is wrong: an ending is
 * not the last event on a log, and a scan searching back for one finds a `Closed` that a
 * later event has moved past, and hides a live trak.
 *
 * **A reader classifies under the trak's log permit**, so a read cannot land its answer
 * after an append has already moved the trak — `src/app/archive.ts` is the one reader.
 *
 * **It keeps each one's title as well as whether it has a parent**, so a search can find a
 * put-away trak by name without opening the log the set exists to keep shut.
 */
export interface ArchiveShape {
  /** Whether this trak is put away. `false` for one nothing has classified yet. */
  readonly holds: (id: TrakId) => Effect.Effect<boolean>
  /**
   * What a put-away trak's log still leaves for the engine, as of its last append —
   * `undefined` for one that is not put away, or that nothing has classified yet.
   */
  readonly owed: (id: TrakId) => Effect.Effect<Owed | undefined>
  /**
   * The put-away traks that have no parent — what a list's archived header counts, once
   * the viewer's level has filtered them, because every header there counts groups, and
   * an archived child is under its parent or is nobody's row.
   */
  readonly parentless: Effect.Effect<readonly TrakId[]>
  /**
   * The put-away traks whose title or id holds `text`, ignoring case — children too,
   * since a search is after a name rather than a row — at most `limit`, by title.
   */
  readonly matching: (text: string, limit: number) => Effect.Effect<readonly ArchivedTrak[]>
  /**
   * Who owns a put-away trak, who it is shared with and its first link up, as its own log has
   * them — `undefined` as `owed` is. A child's and a goal's trak's owner and shares are read
   * off the root the links lead to, never off this.
   */
  readonly access: (id: TrakId) => Effect.Effect<ArchivedAccess | undefined>
  /** Put a trak in from a summary the caller has checked is of its log as it is now. */
  readonly fill: (id: TrakId, facts: ArchivedFacts) => Effect.Effect<void>
  /** Put the trak in or out, from what its log adds up to now. */
  readonly classify: (trak: Trak) => Effect.Effect<void>
  /** The trak is gone. */
  readonly forget: (id: TrakId) => Effect.Effect<void>
}

/** What says who may see a put-away trak. */
export type ArchivedAccess = Pick<ArchivedFacts, "owner" | "shares" | "above">

/** A put-away trak as a search finds it: what it is called, and its id. */
export interface ArchivedTrak {
  readonly id: TrakId
  readonly title: string
}

export class Archive extends Context.Tag("workflow/Archive")<Archive, ArchiveShape>() {}
