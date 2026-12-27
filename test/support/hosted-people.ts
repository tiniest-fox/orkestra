// A host's `People` for a flow: who sees an item is read off its root's owner and shares, in
// place of the one person `pnpm serve` serves, who sees everything.

import { Effect } from "effect"
import { People, type PeopleShape, type Person, sharedLevel } from "../../src/app/people.js"
import type { GoalStore } from "../../src/workflow/ports/goal-store.js"
import type { Store } from "../../src/workflow/ports/store.js"

/**
 * `body` on a host whose people are `listed`, each seeing what they own or were let into —
 * the rule the engine hands a host as `sharedLevel`. A request naming nobody is a turn's own
 * session, which reaches its item, or no tool call would.
 */
export const hostOf = <A, E, R>(listed: readonly Person[], body: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const base = yield* People
    const reads = yield* Effect.context<Store | GoalStore>()
    const people: PeopleShape = {
      ...base,
      levels: (viewer) =>
        Effect.succeed((item) =>
          viewer === undefined
            ? Effect.succeed("owner")
            : sharedLevel(viewer, item).pipe(Effect.provide(reads), Effect.orDie),
        ),
      people: () => Effect.succeed(listed),
    }
    return yield* Effect.provideService(body, People, people)
  })
