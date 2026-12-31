// What `Details` says it holds, and that saying it changes nothing: the real layer over the
// memory store, with every call to the store counted.

import { Effect, Layer, Ref } from "effect"
import { describe, expect, it } from "vitest"
import type { TranscriptEntry } from "../../src/agent/types/transcript-entry.js"
import { Details, DetailsLayer } from "../../src/app/details.js"
import { MemoryStoreLayer } from "../../src/workflow/adapters/store-memory.js"
import { Events } from "../../src/workflow/domain/event.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { Store, type StoreShape } from "../../src/workflow/ports/store.js"

const text = (words: string): TranscriptEntry => ({ _tag: "Text", text: words })

/** `Details` over a store that counts what is asked of it and answers `overrides` first. */
const over = <A, E>(
  body: (calls: Effect.Effect<number>) => Effect.Effect<A, E, Details | Store>,
  overrides: Partial<StoreShape> = {},
): Promise<A> =>
  Effect.gen(function* () {
    const count = yield* Ref.make(0)
    const counted = <B, F>(call: Effect.Effect<B, F>) =>
      Effect.zipRight(
        Ref.update(count, (n) => n + 1),
        call,
      )
    const counting = Layer.effect(
      Store,
      Effect.map(Store, (real) => {
        const store = { ...real, ...overrides }
        return {
          ...store,
          versions: (id: TrakId) => counted(store.versions(id)),
          events: (id: TrakId) => counted(store.events(id)),
          transcript: (id: TrakId) => counted(store.transcript(id)),
        }
      }),
    ).pipe(Layer.provide(MemoryStoreLayer))
    return yield* body(Ref.get(count)).pipe(
      Effect.provide(DetailsLayer.pipe(Layer.provideMerge(counting))),
    )
  }).pipe(Effect.runPromise)

const open = (id: TrakId) => Effect.flatMap(Details, (details) => details.files(id))
const held = Effect.flatMap(Details, (details) => details.held)
const heldIds = Effect.map(held, (traks) => traks.map(({ id }) => id))

/** One more than the number of traks held. */
const NINE = Array.from({ length: 9 }, (_, at) => TrakId.make(`trak-${at}`))
const [first, second] = [TrakId.make("trak-0"), TrakId.make("trak-1")]
const last = TrakId.make("trak-8")

describe("what a host reads of it", () => {
  it("answers nothing at first, then each trak's counts and sizes", () =>
    over(() =>
      Effect.gen(function* () {
        expect(yield* held).toEqual([])
        const store = yield* Store
        yield* store.append(first, [Events.trakCreated("one"), Events.modeChanged("auto")], {
          after: 0,
        })
        yield* store.appendTranscript(first, text("hello"))
        yield* open(first)
        yield* open(second)
        const now = yield* held
        expect(now).toMatchObject([
          { id: first, events: { entries: 2 }, transcript: { entries: 1 } },
          { id: second, events: { entries: 0 }, transcript: { entries: 0 } },
        ])
        expect(now[0]?.events.bytes).toBeGreaterThan(now[1]?.events.bytes ?? Infinity)
        expect(now[0]?.transcript.bytes).toBeGreaterThan(now[1]?.transcript.bytes ?? Infinity)
      }),
    ))

  it("answers a size that grows with the transcript once the longer one is held", () =>
    over(() =>
      Effect.gen(function* () {
        const store = yield* Store
        yield* store.append(first, [Events.trakCreated("one")], { after: 0 })
        yield* store.appendTranscript(first, text("x".repeat(1000)))
        yield* open(first)
        const [before] = yield* held
        yield* store.appendTranscript(first, text("ж".repeat(1000)))
        expect(yield* held).toEqual([before])
        yield* open(first)
        const [after] = yield* held
        expect(after?.events).toEqual(before?.events)
        expect(after?.transcript.entries).toBe(2)
        // Two bytes a character, because the text is outside ASCII.
        expect(after?.transcript.bytes).toBeGreaterThan((before?.transcript.bytes ?? 0) + 2000)
      }),
    ))

  it("drops a trak once it is evicted", () =>
    over(() =>
      Effect.gen(function* () {
        yield* Effect.forEach(NINE, open)
        expect(yield* heldIds).toEqual(NINE.slice(1))
      }),
    ))
})

describe("what reading it costs", () => {
  it("asks the store for nothing and leaves the eviction order as it was", () =>
    over((calls) =>
      Effect.gen(function* () {
        yield* Effect.forEach(NINE.slice(0, 8), open)
        const before = yield* calls
        yield* held
        expect(yield* held).toHaveLength(8)
        expect(yield* calls).toBe(before)
        yield* open(last)
        expect(yield* heldIds).toEqual(NINE.slice(1))
      }),
    ))

  it("measures a transcript when a host asks, never on a poll, and once until it is replaced", () => {
    let walks = 0
    let version = 0
    const watched = (): TranscriptEntry => ({
      _tag: "Text",
      get text() {
        walks += 1
        return "words"
      },
    })
    return over(
      () =>
        Effect.gen(function* () {
          yield* open(first)
          yield* open(first)
          expect(walks).toBe(0)
          yield* held
          yield* open(first)
          yield* held
          expect(walks).toBe(1)
          version += 1
          yield* open(first)
          expect(walks).toBe(1)
          yield* held
          expect(walks).toBe(2)
        }),
      {
        versions: () => Effect.sync(() => ({ log: "0", transcript: String(version) })),
        transcript: () => Effect.sync(() => [watched()]),
      },
    )
  })
})
