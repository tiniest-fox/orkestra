import { Context, type Effect } from "effect"
import type { McpView } from "../../agent/types/mcp.js"
import type { TranscriptEntry } from "../../agent/types/transcript-entry.js"
import type { Event } from "../domain/event.js"
import type { TrakSummary } from "../domain/summary.js"
import type { TrakId } from "../domain/trak.js"
import type { AppendAt, AppendFailed, StoreFailed, StoreUndecodable } from "./store-errors.js"

/**
 * How each of a trak's two files stands: a token per file that changes whenever the
 * file does, and only then. Two equal tokens mean the file reads the same, which is
 * what lets a reader keep what it decoded and ask this instead of reading again.
 * Opaque: the file store's is the file's own mtime and size, the memory store's a
 * count of writes, and nothing outside the adapter reads either.
 */
export interface StoreVersions {
  readonly log: string
  readonly transcript: string
}

/** One saved summary, and how many events its trak's log holds now. */
export interface SavedSummary {
  readonly id: TrakId
  readonly summary: TrakSummary
  /**
   * The log's length as of this load, which is not always `summary.events`: the log may have
   * grown since the save, and the reader is the one that compares the two.
   */
  readonly logged: number
}

/**
 * Tier 1 (event log) and tier 2 (transcript) behind one port.
 * The whole surface — compare orkestra-store's 55-method trait.
 */
export interface StoreShape {
  /** Fails as `StoreConflict` unless the log is still `at.after` events long. */
  readonly append: (
    id: TrakId,
    events: readonly Event[],
    at: AppendAt,
  ) => Effect.Effect<void, AppendFailed>
  /** The two files' versions, for a trak that has none as much as one that has both. */
  readonly versions: (id: TrakId) => Effect.Effect<StoreVersions, StoreFailed>
  readonly events: (id: TrakId) => Effect.Effect<readonly Event[], StoreFailed | StoreUndecodable>
  readonly list: () => Effect.Effect<readonly TrakId[], StoreFailed>
  readonly appendTranscript: (
    id: TrakId,
    entry: TranscriptEntry,
  ) => Effect.Effect<void, StoreFailed>
  readonly transcript: (
    id: TrakId,
  ) => Effect.Effect<readonly TranscriptEntry[], StoreFailed | StoreUndecodable>
  /**
   * Keep the view an MCP tool's call left, under that call's id — beside the
   * transcript, never in it: a view's HTML is the size of a document, and a transcript
   * line names where it is. Written once, when the call completes, and replaced whole
   * by a second write under the same id.
   */
  readonly saveView: (id: TrakId, call: string, view: McpView) => Effect.Effect<void, StoreFailed>
  /** The view kept for `call`, or `undefined` where none was — an unknown trak included. */
  readonly view: (
    id: TrakId,
    call: string,
  ) => Effect.Effect<McpView | undefined, StoreFailed | StoreUndecodable>
  /**
   * Every summary saved, each with its trak's log length now. One call for the whole store,
   * since a start makes it before anything else: an adapter counts a log without parsing any
   * line of it, and a database answers in one query.
   *
   * **A summary that will not decode is left out, never a failure** — the same answer as one
   * never saved, for which the reader reads the log. `StoreFailed` is only a store that could
   * not answer. One of another `format` that does decode is returned, for the reader to refuse.
   *
   * **A summary must not survive its log, whoever removed the trak.** An older release can
   * share the store, and its `remove` knows no summaries: one it left behind would look
   * current for a trak made again under the same id with as many events, and could show it to
   * the wrong person. So a database ties the two together itself, by a trigger or a foreign
   * key, rather than in this release's `remove` alone.
   */
  readonly summaries: () => Effect.Effect<readonly SavedSummary[], StoreFailed>
  /**
   * Keep `summary` for `id`, replacing the one before it. `version` is the `versions(id).log`
   * the caller read **before** it read the events the summary was made from.
   *
   * **Writes nothing, and does not fail, unless the log's version is still `version` and its
   * length is `summary.events`**, both checked in the transaction that writes. The length
   * alone is not enough: a trak removed and made again under the same id reaches the same
   * length with another log. Held to both, a summary can only ever be of the log as it stood,
   * so any later append leaves it visibly short — on a store several engines write to, where
   * no permit covers them all, as much as on one.
   */
  readonly saveSummary: (
    id: TrakId,
    summary: TrakSummary,
    version: string,
  ) => Effect.Effect<void, StoreFailed>
  /**
   * Wipe one trak — the event log, the transcript, every view kept and its summary. Unknown
   * id: a no-op. `FileStoreLayer` implements this by removing the whole trak
   * directory, which also deletes any `run.json` a `Runs` implementation
   * keeps beside it — a cross-port dependency this contract does not
   * otherwise know about. A caller that wants custody cleared too must close
   * its `Runs.claim` scope *before* calling `remove`, not around it: the
   * claim's release re-creates the directory it just watched get deleted.
   * See `ork.ts`'s `wipeTraks` for the caller that gets this right.
   */
  readonly remove: (id: TrakId) => Effect.Effect<void, StoreFailed>
}

export class Store extends Context.Tag("workflow/Store")<Store, StoreShape>() {}
