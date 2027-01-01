// The shared reads of a start, in memory. `archive.ts` is what reads through them, and
// `archive-fill.ts` begins and ends them.

import { Deferred, Effect, Exit, HashMap, Layer, Option, Ref } from "effect"
import type { TrakId } from "../workflow/domain/trak.js"
import { type Live, type StartPass, StartReads } from "../workflow/ports/start-reads.js"
import type { StoreFailed, StoreUndecodable } from "../workflow/ports/store-errors.js"

/** One log's read, in flight or done. `None` is a read that was interrupted. */
type Reading = Deferred.Deferred<Option.Option<Live | undefined>, StoreFailed | StoreUndecodable>

interface Start {
  readonly going: boolean
  readonly readings: HashMap.HashMap<TrakId, Reading>
  /** The first passes still to end. */
  readonly awaited: readonly StartPass[]
}

const PASSES: readonly StartPass[] = ["conversations", "conditions", "forge", "goals"]

export const StartReadsLayer = Layer.effect(
  StartReads,
  Effect.gen(function* () {
    const start = yield* Ref.make<Start>({
      going: false,
      readings: HashMap.empty(),
      awaited: PASSES,
    })
    const over = yield* Deferred.make<void>()
    const open = yield* Deferred.make<void>()

    const drop = (id: TrakId) =>
      Ref.update(start, (s) => ({ ...s, readings: HashMap.remove(s.readings, id) }))

    /** Answer everyone waiting on `mine`, and forget it unless it read the log. */
    const settle = (
      id: TrakId,
      mine: Reading,
      exit: Exit.Exit<Live | undefined, StoreFailed | StoreUndecodable>,
    ) =>
      Effect.gen(function* () {
        if (Exit.isSuccess(exit)) return yield* Deferred.succeed(mine, Option.some(exit.value))
        // Only its own: after a drop, another reader's may be in its place.
        yield* Ref.update(start, (s) =>
          Option.contains(HashMap.get(s.readings, id), mine)
            ? { ...s, readings: HashMap.remove(s.readings, id) }
            : s,
        )
        // One reader's interruption is not the answer for the others: each asks again.
        return yield* Exit.isInterrupted(exit)
          ? Deferred.succeed(mine, Option.none())
          : Deferred.failCause(mine, exit.cause)
      })

    const read = <R>(
      id: TrakId,
      load: Effect.Effect<Live | undefined, StoreFailed | StoreUndecodable, R>,
    ): Effect.Effect<Live | undefined, StoreFailed | StoreUndecodable, R> =>
      Effect.uninterruptibleMask((restore) =>
        Effect.gen(function* () {
          const mine: Reading = yield* Deferred.make<
            Option.Option<Live | undefined>,
            StoreFailed | StoreUndecodable
          >()
          const held = yield* Ref.modify(start, (s): readonly [Reading | undefined, Start] => {
            if (!s.going) return [undefined, s]
            const found = Option.getOrUndefined(HashMap.get(s.readings, id))
            return found === undefined
              ? [mine, { ...s, readings: HashMap.set(s.readings, id, mine) }]
              : [found, s]
          })
          if (held === undefined) return yield* restore(load)
          if (held === mine) {
            return yield* Effect.onExit(restore(load), (exit) => settle(id, mine, exit))
          }
          const answer = yield* restore(Deferred.await(held))
          return Option.isSome(answer) ? answer.value : yield* restore(read(id, load))
        }),
      )

    const release = Effect.zipRight(
      Ref.update(start, (s) => ({ ...s, going: false, readings: HashMap.empty() })),
      Effect.asVoid(Deferred.succeed(over, undefined)),
    )

    const passed = (pass: StartPass) =>
      Effect.flatMap(
        Ref.updateAndGet(start, (s) => ({ ...s, awaited: s.awaited.filter((p) => p !== pass) })),
        (s) => (s.going && s.awaited.length === 0 ? release : Effect.void),
      )

    return StartReads.of({
      begin: Ref.update(start, (s) => ({ ...s, going: true })),
      read,
      drop,
      passed,
      release,
      ended: Deferred.await(over),
      answering: Effect.asVoid(Deferred.succeed(open, undefined)),
      answered: Deferred.await(open),
    })
  }),
)
