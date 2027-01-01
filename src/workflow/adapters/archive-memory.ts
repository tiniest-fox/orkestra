// The archived set, in memory: what is known of each trak that is put away.
//
// A start fills it from the summaries the store keeps, or from the logs, which are the
// authority — `src/app/archive-fill.ts`. What is held per trak is its `ArchivedFacts`, so a
// repository of thousands of archived traks costs a map of thousands of small entries rather
// than a projection of each.

import { Effect, HashMap, Layer, Option, Ref, Struct } from "effect"
import type { Owed } from "../domain/owed.js"
import { type ArchivedFacts, archivedFacts } from "../domain/summary.js"
import type { Trak, TrakId } from "../domain/trak.js"
import { Archive, type ArchivedAccess, type ArchivedTrak } from "../ports/archive.js"

export const MemoryArchiveLayer = Layer.effect(
  Archive,
  Effect.gen(function* () {
    const held = yield* Ref.make(HashMap.empty<TrakId, ArchivedFacts>())

    const holds = (id: TrakId): Effect.Effect<boolean> =>
      Effect.map(Ref.get(held), (all) => HashMap.has(all, id))

    const facts = (id: TrakId) =>
      Effect.map(Ref.get(held), (all) => Option.getOrUndefined(HashMap.get(all, id)))

    const owed = (id: TrakId): Effect.Effect<Owed | undefined> =>
      Effect.map(facts(id), (found) => found?.owed)

    const access = (id: TrakId): Effect.Effect<ArchivedAccess | undefined> =>
      Effect.map(facts(id), (found) =>
        found === undefined ? undefined : Struct.pick(found, "owner", "shares", "above"),
      )

    const parentless: Effect.Effect<readonly TrakId[]> = Effect.map(Ref.get(held), (all) => {
      const ids: TrakId[] = []
      for (const [id, trak] of all) if (trak.parentless) ids.push(id)
      return ids
    })

    const matching = (text: string, limit: number): Effect.Effect<readonly ArchivedTrak[]> =>
      Effect.map(Ref.get(held), (all) => {
        const needle = text.toLowerCase()
        const found: ArchivedTrak[] = []
        for (const [id, trak] of all) {
          if (trak.title.toLowerCase().includes(needle) || id.toLowerCase().includes(needle))
            found.push({ id, title: trak.title })
        }
        return found.sort((a, b) => a.title.localeCompare(b.title)).slice(0, limit)
      })

    const forget = (id: TrakId): Effect.Effect<void> =>
      Ref.update(held, (all) => HashMap.remove(all, id))

    const fill = (id: TrakId, known: ArchivedFacts): Effect.Effect<void> =>
      Ref.update(held, (all) => HashMap.set(all, id, known))

    const classify = (trak: Trak): Effect.Effect<void> => {
      const known = archivedFacts(trak)
      return known === undefined ? forget(trak.id) : fill(trak.id, known)
    }

    return { holds, owed, parentless, matching, access, fill, classify, forget }
  }),
)
