// `StageMemory` over this process's own figures, kept in a list that forgets its oldest.
//
// **Two reads and no more**: `/proc/self/status` and `process.memoryUsage()`. `smaps` and
// `smaps_rollup` walk every mapping, and a heap snapshot or a forced collection stops the
// engine. Read synchronously, because the kernel answers from memory and a read queued behind
// git's on the thread pool would be of a later moment than the stage's.

import { readFileSync } from "node:fs"
import { Clock, Effect, Layer, Ref } from "effect"
import { rssAnonOf } from "../logic/rss-anon.js"
import { type MemoryReading, StageMemory, type StageReading } from "../ports/stage-memory.js"

/** How many stages are kept: about thirty turns in new sandboxes. */
const KEPT = 300

const privateRss = (): Pick<MemoryReading, "privateRss"> => {
  try {
    const bytes = rssAnonOf(readFileSync("/proc/self/status", "utf8"))
    return bytes === undefined ? {} : { privateRss: bytes }
  } catch {
    // No `/proc`, as on macOS.
    return {}
  }
}

const processMemory = (): MemoryReading => {
  const { rss, heapUsed, heapTotal, external, arrayBuffers } = process.memoryUsage()
  return { ...privateRss(), rss, heapUsed, heapTotal, external, arrayBuffers }
}

/** `read` takes one reading; one that throws is a reading with every figure absent. */
export const stageMemoryLayer = (
  read: () => MemoryReading = processMemory,
): Layer.Layer<StageMemory> =>
  Layer.effect(
    StageMemory,
    Effect.gen(function* () {
      const kept = yield* Ref.make<readonly StageReading[]>([])
      const now = Effect.orElseSucceed(Effect.try(read), (): MemoryReading => ({}))
      return {
        now,
        recent: Ref.get(kept),
        begin: (trak, stage) =>
          Effect.gen(function* () {
            const open = yield* Ref.make(true)
            const startedAt = yield* Clock.currentTimeMillis
            const before = yield* now
            // Uninterruptible, or a turn stopped here would be ended and never listed.
            return (outcome) =>
              Effect.uninterruptible(
                Effect.gen(function* () {
                  if (!(yield* Ref.getAndSet(open, false))) return
                  const after = yield* now
                  // A wall clock set back mid-stage would otherwise read as a negative time.
                  const ms = Math.max(0, (yield* Clock.currentTimeMillis) - startedAt)
                  yield* Ref.update(kept, (all) => {
                    const seq = (all.at(-1)?.seq ?? 0) + 1
                    const entry = { seq, trak, stage, startedAt, ms, outcome, before, after }
                    return [...all, entry].slice(-KEPT)
                  })
                }),
              )
          }),
      }
    }),
  )
