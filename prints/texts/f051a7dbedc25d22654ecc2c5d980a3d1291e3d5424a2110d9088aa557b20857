// The one way a surface reads a trak it might not want: past the `Archive` first, and
// classifying what it reads. The list, the sweeps, the rest report, the conversations owed at
// boot and the goals' reconcile pass go through here, so none of them opens a put-away trak
// to learn that it has no work. **While the engine starts they share one read of each log**
// (`StartReads`), the one `archive-fill.ts` made where it had to read.
//
// **Under the trak's log permit**, because a read that classified after an append had
// moved the trak would land the older answer on top of the newer one: a trak closed
// between the read and the classification would stay live until its next append, and
// one whose archive failed in that window would stay hidden. Every append holds the
// same permit, so the two are ordered and the classification is always of the log as it
// is. A read holds it for a file read and nothing else — the rule `Locks` states.
//
// **It classifies the `Idle` memory as well**, under the same permit and for the same
// reason, from the same read — so a trak's first read after an append is what learns
// whether it may go idle and when it was last active.

import { Effect } from "effect"
import { type Owed, owedOf, owedPutAway } from "../workflow/domain/owed.js"
import { replayHistory } from "../workflow/domain/replay.js"
import { archived, type TrakId } from "../workflow/domain/trak.js"
import { Archive } from "../workflow/ports/archive.js"
import { Idle } from "../workflow/ports/idle.js"
import { Locks } from "../workflow/ports/locks.js"
import { type Live, StartReads } from "../workflow/ports/start-reads.js"
import { Store } from "../workflow/ports/store.js"
import type { StoreFailed, StoreUndecodable } from "../workflow/ports/store-errors.js"

/** Read and replay one log and classify what it adds up to, put away or not. */
export const readLog = (
  id: TrakId,
): Effect.Effect<Live, StoreFailed | StoreUndecodable, Store | Archive | Idle | Locks> =>
  Effect.gen(function* () {
    const store = yield* Store
    const archive = yield* Archive
    const idle = yield* Idle
    return yield* (yield* Locks).withLog(id)(
      Effect.gen(function* () {
        const events = yield* store.events(id)
        const trak = replayHistory(id, events)
        yield* archive.classify(trak)
        yield* idle.classify(trak, events)
        return { trak, events }
      }),
    )
  })

/**
 * The trak and its log, or nothing for one that is put away — without a read where the
 * set already says so. A log this build cannot decode escapes as it does from `Store`,
 * for the caller to leave out on its own terms.
 *
 * **While the engine starts, the answer may be a read another caller made**: enough to say
 * whether there is work. Act only on a log read again under its permit.
 */
export const liveTrak = (
  id: TrakId,
): Effect.Effect<
  Live | undefined,
  StoreFailed | StoreUndecodable,
  Store | Archive | Idle | Locks | StartReads
> =>
  Effect.gen(function* () {
    if (yield* (yield* Archive).holds(id)) return undefined
    return yield* (yield* StartReads).read(
      id,
      Effect.map(readLog(id), (read) => (archived(read.trak.state) ? undefined : read)),
    )
  })

/** What a trak's log leaves for the engine, with the read it came from where that is a live one. */
interface Standing {
  readonly owed: Owed
  readonly live: Live | undefined
}

/**
 * What the trak is owed: off the `Archive` for one that is put away, its log shut, and off
 * `liveTrak` for any other. It decides only whether there is work, as `liveTrak` does.
 */
export const standingOf = (
  id: TrakId,
): Effect.Effect<
  Standing,
  StoreFailed | StoreUndecodable,
  Store | Archive | Idle | Locks | StartReads
> =>
  Effect.gen(function* () {
    const archive = yield* Archive
    const putAway = yield* archive.owed(id)
    if (putAway !== undefined) return { owed: putAway, live: undefined }
    const live = yield* liveTrak(id)
    if (live !== undefined) return { owed: owedOf(live.trak, live.events), live }
    // Put away, as the read has just learned.
    const learned = yield* archive.owed(id)
    if (learned !== undefined) return { owed: learned, live: undefined }
    // Its log moved between the two, so neither answer is of it as it is.
    const read = yield* readLog(id)
    return archived(read.trak.state)
      ? { owed: owedPutAway(read.trak), live: undefined }
      : { owed: owedOf(read.trak, read.events), live: read }
  })
