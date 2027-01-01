// The start, as far as the traks' logs go: the `Archive` filled before anything reads it, and
// the shared reads (`StartReads`) begun before the first read and let go of when the start ends.
//
// A trak whose saved summary is still of its log goes in the archived set with its log shut.
// Every other log is read here, once, through the shared reads, so what follows finds the
// live ones already read. A store no release saved a summary in has every log read, and the
// summaries that gives are saved only once the start is over and the engine answers.

import { Duration, Effect, ExecutionStrategy, Exit, Layer, Option, Scope, Stream } from "effect"
import { SUMMARY_FORMAT, summaryOf, type TrakSummary } from "../workflow/domain/summary.js"
import { archived, TrakId } from "../workflow/domain/trak.js"
import { Archive } from "../workflow/ports/archive.js"
import { Idle } from "../workflow/ports/idle.js"
import { Locks } from "../workflow/ports/locks.js"
import { StartReads } from "../workflow/ports/start-reads.js"
import { type SavedSummary, Store } from "../workflow/ports/store.js"
import { StoreWatch } from "../workflow/ports/store-watch.js"
import { liveTrak, readLog } from "./archive.js"
import { asEngineAction } from "./engine-actions.js"

/**
 * The longest a start lasts. A first pass may never end here: another engine copy can hold
 * its job, a drill runs none, and the forge can be slow to answer.
 */
export const START_LIMIT = Duration.minutes(1)

/** How long after the engine answers the saves begin, which leaves the first list to itself. */
export const SAVES_AFTER = Duration.seconds(1)

/** The shortest pause after a save. */
const BETWEEN_SAVES = Duration.millis(10)

/** A summary made from a log this start read, still to be saved. */
interface Unsaved {
  readonly id: TrakId
  readonly summary: TrakSummary
  readonly version: string
}

/** Whether the summary is of the log as it is now, in the format this build makes. */
const current = ({ summary, logged }: SavedSummary): boolean =>
  summary.events === logged && summary.format === SUMMARY_FORMAT

/** Read one log, answering its summary where the trak turns out to be archived. */
const readUnsummarized = (id: TrakId) =>
  Effect.gen(function* () {
    const store = yield* Store
    const found: Unsaved[] = []
    yield* (yield* StartReads).read(
      id,
      Effect.gen(function* () {
        // Before the events, as `saveSummary` asks.
        const version = (yield* store.versions(id)).log
        const read = yield* readLog(id)
        const summary = summaryOf(read.trak, read.events.length)
        if (summary !== undefined) found.push({ id, summary, version })
        return archived(read.trak.state) ? undefined : read
      }),
    )
    return found
  }).pipe(
    // Left to the sweeps, which read it again and say so on each pass.
    Effect.catchTag("StoreUndecodable", () => Effect.succeed([])),
    Effect.catchTag("StoreFailed", (e) =>
      Effect.as(Effect.logWarning(`archive: trak ${id} not read at the start: ${e.reason}`), []),
    ),
  )

/** Fill the `Archive`, and answer the summaries it had to make. */
const fillArchive = Effect.gen(function* () {
  const store = yield* Store
  const archive = yield* Archive
  const saved = yield* store
    .summaries()
    .pipe(
      Effect.catchTag("StoreFailed", (e) =>
        Effect.as(
          Effect.logWarning(`archive: no summaries, so every log is read: ${e.reason}`),
          [],
        ),
      ),
    )
  const usable = new Set<TrakId>()
  for (const entry of saved.filter(current)) {
    yield* archive.fill(entry.id, entry.summary)
    usable.add(entry.id)
  }
  const unread = (yield* store.list()).filter((id) => !usable.has(id))
  return (yield* Effect.forEach(unread, readUnsummarized)).flat()
}).pipe(
  Effect.catchTag("StoreFailed", (e) =>
    Effect.as(Effect.logWarning(`archive: not filled at the start: ${e.reason}`), []),
  ),
)

/**
 * Save what the fill made, once the engine answers. One warning for all that fail, since a
 * store that refuses one save refuses every one; the next start makes them again.
 *
 * **The sleeps are what let anything else run.** A SQLite save holds the event loop for a whole
 * transaction, and an Effect that only yields between two can go on without the loop ever
 * turning: no request is read, and no stop is heard, until the last is done. Each pause is as
 * long as the save before it, so a slow disk leaves half the loop free. A stop interrupts one,
 * and the next start makes what is left.
 */
const saveAll = (unsaved: readonly Unsaved[]) =>
  Effect.gen(function* () {
    const store = yield* Store
    yield* Effect.sleep(SAVES_AFTER)
    const refused: string[] = []
    for (const { id, summary, version } of unsaved) {
      const [took] = yield* store.saveSummary(id, summary, version).pipe(
        Effect.catchTag("StoreFailed", (e) => Effect.sync(() => void refused.push(e.reason))),
        Effect.timed,
      )
      yield* Effect.sleep(Duration.max(took, BETWEEN_SAVES))
    }
    if (refused[0] !== undefined) {
      yield* Effect.logWarning(
        `archive: ${String(refused.length)} of ${String(unsaved.length)} summaries not saved: ${refused[0]}`,
      )
    }
  })

/**
 * Under an external store, forget what the start read of each trak another copy writes to.
 * Subscribes now, and answers the following itself, to run once the `Archive` is filled: news
 * heard during the fill would otherwise be dealt with before the older summary it is about was
 * put in.
 *
 * **Subscribed before the first read**, which `EngineSeams.watch` is not: it runs over the
 * drives, after the fill. A write between the two would otherwise leave a trak archived here
 * whose archive had failed, hidden until its next append.
 *
 * The second drop is under the log permit, so it follows a read that was in flight, whose
 * answer is put in the `Archive` and `Idle` under that permit. With no news, no read can be
 * shared, so a failure ends the start.
 */
const followWrites = Effect.gen(function* () {
  const watch = yield* Effect.serviceOption(StoreWatch)
  if (Option.isNone(watch)) return Effect.void
  const reads = yield* StartReads
  const archive = yield* Archive
  const idle = yield* Idle
  const locks = yield* Locks
  const unheard = (e: { readonly reason: string }) =>
    Effect.zipRight(
      Effect.logWarning(`archive: writes not followed at the start: ${e.reason}`),
      reads.release,
    )
  const moved = (id: TrakId) =>
    Effect.gen(function* () {
      yield* reads.drop(id)
      const was = yield* locks.withLog(id)(
        Effect.gen(function* () {
          const held = yield* archive.holds(id)
          yield* Effect.all([reads.drop(id), archive.forget(id), idle.forget(id)])
          return held
        }),
      )
      // Put back where it is still archived: a search asks the `Archive` and reads no log. One
      // that cannot be read stays out, for the next reader to say why.
      if (was) yield* Effect.ignore(liveTrak(id))
    })
  return yield* watch.value.subscribe.pipe(
    Effect.map((changes) =>
      Stream.runForEach(changes, (change) =>
        change.of === "trak" && change.kind === "log"
          ? moved(TrakId.make(change.key))
          : Effect.void,
      ).pipe(Effect.catchTag("StoreFailed", unheard)),
    ),
    Effect.catchTag("StoreFailed", (e) => Effect.as(unheard(e), Effect.void)),
  )
})

/**
 * Begin the start and fill the `Archive`, before any layer over this one is built; then end
 * the start in the background, and save the summaries the fill made where `saves`. A drill
 * saves none, since it writes nothing, and neither does an engine whose entry point never says
 * that it answers (`StartReads.answering`).
 */
export const archiveFillLayer = (saves: boolean) =>
  Layer.scopedDiscard(
    Effect.gen(function* () {
      const reads = yield* StartReads
      yield* reads.begin
      const following = yield* Scope.fork(yield* Effect.scope, ExecutionStrategy.sequential)
      const follow = yield* Scope.extend(followWrites, following)
      const unsaved = yield* fillArchive
      yield* Effect.forkIn(follow, following)
      yield* Effect.forkScoped(
        Effect.gen(function* () {
          yield* Effect.timeoutOption(reads.ended, START_LIMIT)
          yield* reads.release
          yield* Scope.close(following, Exit.void)
          if (!saves || unsaved.length === 0) return
          yield* reads.answered
          // Counted as the engine's own work, so a host does not take it for one at rest.
          yield* asEngineAction(saveAll(unsaved))
        }),
      )
    }),
  )
