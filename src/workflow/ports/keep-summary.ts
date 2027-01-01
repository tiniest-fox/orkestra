// Saving the summary of a trak an append has just left archived. Called by the publishing
// store, and under an external store by what follows the store's news (`EngineSeams.watch`).

import { Effect } from "effect"
import { replayHistory } from "../domain/replay.js"
import { summaryOf } from "../domain/summary.js"
import type { TrakId } from "../domain/trak.js"
import type { StoreShape } from "./store.js"

/**
 * Save `id`'s summary, made from its log as it is now; nothing for a trak that is not
 * archived. **Never fails**: a summary not saved is made at the next start, so a failure is
 * logged and the append it follows stands.
 *
 * It reads the log rather than taking the caller's replay, because `saveSummary` needs the
 * version read before the events were.
 */
export const keepSummary = (
  store: Pick<StoreShape, "versions" | "events" | "saveSummary">,
  id: TrakId,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    const { log } = yield* store.versions(id)
    const events = yield* store.events(id)
    const summary = summaryOf(replayHistory(id, events), events.length)
    if (summary !== undefined) yield* store.saveSummary(id, summary, log)
  }).pipe(
    Effect.catchAll((e) => Effect.logWarning(`trak ${id}: its summary is not saved: ${e.reason}`)),
  )
