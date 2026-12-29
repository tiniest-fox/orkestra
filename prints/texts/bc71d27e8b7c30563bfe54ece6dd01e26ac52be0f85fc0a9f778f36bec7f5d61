// A new sandbox's seed running in the background, held in this engine's memory — see
// `Seeds`. A run is forked off the caller's fiber, detached from it, so it outlives the
// drive that started it and carries that drive's fiber state, the lease fence `Locks`
// hands its appends among it. Forked on the runtime this layer was built with instead, a
// run's appends would be a press's, and a copy that lost the trak would still write the
// times of the seed it was made to stop. `stop` ends one, and closing the layer ends every
// run still going.

import { Deferred, Effect, FiberMap, Layer, Ref } from "effect"
import type { TrakId } from "../domain/trak.js"
import { type SeedOutcome, Seeds } from "../ports/seeds.js"

/** One run: what it settled on, how many of its waiters report a failure, and its `gated`. */
interface Run {
  readonly outcome: Deferred.Deferred<SeedOutcome>
  readonly reporting: Ref.Ref<number>
  readonly gated: boolean
}

export const MemorySeedsLayer = Layer.scoped(
  Seeds,
  Effect.gen(function* () {
    const runs = yield* Ref.make<ReadonlyMap<TrakId, Run>>(new Map())
    const fibers = yield* FiberMap.make<TrakId>()

    const start = (id: TrakId, run: Effect.Effect<void>, gated: boolean) =>
      Effect.gen(function* () {
        const held = (yield* Ref.get(runs)).get(id)
        if (held !== undefined && !(yield* Deferred.isDone(held.outcome))) return
        const next: Run = {
          outcome: yield* Deferred.make<SeedOutcome>(),
          reporting: yield* Ref.make(0),
          gated,
        }
        yield* Ref.update(runs, (all) => new Map(all).set(id, next))
        yield* FiberMap.run(fibers, id, run)
      })

    const settle = (id: TrakId, outcome: SeedOutcome) =>
      Effect.gen(function* () {
        const held = (yield* Ref.get(runs)).get(id)
        if (held === undefined) return false
        yield* Deferred.succeed(held.outcome, outcome)
        return (yield* Ref.get(held.reporting)) > 0
      })

    const outcome = (id: TrakId, reports: boolean) =>
      Effect.flatMap(Ref.get(runs), (all) => {
        const held = all.get(id)
        if (held === undefined) return Effect.succeed(undefined)
        const count = (by: number) =>
          reports ? Ref.update(held.reporting, (n) => n + by) : Effect.void
        return Effect.acquireUseRelease(
          count(1),
          () => Deferred.await(held.outcome),
          () => count(-1),
        )
      })

    // `remove` interrupts and awaits, so once it returns nothing after it in the run has
    // happened or will; the outcome is interrupted after, so no waiter hangs on a run gone.
    const stop = (id: TrakId) =>
      Effect.gen(function* () {
        yield* FiberMap.remove(fibers, id)
        const held = (yield* Ref.get(runs)).get(id)
        if (held === undefined) return
        yield* Ref.update(runs, (all) => {
          const left = new Map(all)
          left.delete(id)
          return left
        })
        yield* Deferred.interrupt(held.outcome)
      })

    return {
      stop,
      start,
      started: (id: TrakId) => Effect.map(Ref.get(runs), (all) => all.has(id)),
      running: (id: TrakId) => FiberMap.has(fibers, id),
      gated: (id: TrakId) => Effect.map(Ref.get(runs), (all) => all.get(id)?.gated === true),
      settle,
      outcome,
    }
  }),
)
