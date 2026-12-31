// The boot's hold on agent work, in this engine's memory — see `BootHold`. Built per engine,
// so two engines in one process each hold their own, and `standing` from the first moment:
// a watcher built over it can start a turn before the engine answers its first request.

import { Deferred, Effect, Layer } from "effect"
import { BootHold } from "../ports/boot-hold.js"

export const MemoryBootHoldLayer = (standing: boolean) =>
  Layer.effect(
    BootHold,
    Effect.gen(function* () {
      const ended = yield* Deferred.make<void>()
      if (!standing) yield* Deferred.succeed(ended, undefined)
      return {
        standing: Effect.map(Deferred.isDone(ended), (done) => !done),
        released: Deferred.await(ended),
        release: Effect.asVoid(Deferred.succeed(ended, undefined)),
      }
    }),
  )
