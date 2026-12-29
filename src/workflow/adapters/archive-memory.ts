// The archived set, in memory: which traks are put away, whether each has a parent, and
// what each is called.
//
// Nothing durable, on purpose — the log is the only durable thing, and this is a fact
// derived from it that a restart derives again. What is held per trak is a boolean, a
// title and what its log still owes, so a repository of thousands of archived traks costs a map of thousands of small
// entries rather than a projection of each.

import { Effect, HashMap, Layer, Option, Ref } from "effect"
import { type Owed, owedPutAway } from "../domain/owed.js"
import { archived, type Trak, type TrakId } from "../domain/trak.js"
import { Archive, type ArchivedTrak } from "../ports/archive.js"

/** What is kept of one put-away trak. */
interface Held {
  /** Whether it has no parent — the ones a list's count is of. */
  readonly parentless: boolean
  readonly title: string
  readonly owed: Owed
}

export const MemoryArchiveLayer = Layer.effect(
  Archive,
  Effect.gen(function* () {
    const held = yield* Ref.make(HashMap.empty<TrakId, Held>())

    const holds = (id: TrakId): Effect.Effect<boolean> =>
      Effect.map(Ref.get(held), (all) => HashMap.has(all, id))

    const owed = (id: TrakId): Effect.Effect<Owed | undefined> =>
      Effect.map(Ref.get(held), (all) => Option.getOrUndefined(HashMap.get(all, id))?.owed)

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

    // The title a list row would draw: the plan's, and the request until there is one.
    const classify = (trak: Trak): Effect.Effect<void> =>
      Ref.update(held, (all) =>
        archived(trak.state)
          ? HashMap.set(all, trak.id, {
              parentless: trak.parent === undefined,
              title: trak.plan?.title ?? trak.description,
              owed: owedPutAway(trak),
            })
          : HashMap.remove(all, trak.id),
      )

    const forget = (id: TrakId): Effect.Effect<void> =>
      Ref.update(held, (all) => HashMap.remove(all, id))

    return { holds, owed, parentless, matching, classify, forget }
  }),
)
