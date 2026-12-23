// A slice of a trak's diff, kept briefly after it is read — so a reader scrolling the
// Changes tab, whose cards each ask for their own lines, costs one `git diff` rather than
// one per card.
//
// Here rather than in `vcs/` for `details.ts`'s reason: it is memory for one route, and
// what it keeps is an answer to a person rather than anything the engine acts on.
//
// **Only a read by path takes a kept answer, unless the range cannot move.** The summary
// and the count are what tell a reader the slice changed — the count is asked once per
// stamp of the agent's activity and never again — so each reads git and replaces what is
// kept. A read by path follows a summary the reader is already looking at, so the answer
// that summary came from is the one its cards should be filled from. A range between two
// commits never moves, so any read takes it while it is held.
//
// **Bounded, and nothing durable.** An entry is a whole slice, up to the parser's caps, so
// only the last few are held, and a slice that can move is dropped once it is old enough
// that the reader has surely asked for a fresh summary since.

import { Clock, Context, Effect, Layer, Ref } from "effect"
import { ChangeRange, type Changes } from "../vcs/index.js"
import type { GitFailed } from "../vcs/types/errors.js"
import { Vcs } from "../vcs/ports/vcs.js"

/** How many slices are held at once: the slices a few open tabs are showing. */
const KEPT = 8

/** How long a slice that can move is held — two polls of the uncommitted slice. */
const MOVING_MS = 30_000

/** How long a range between two commits is held, which bounds memory rather than staleness. */
const FIXED_MS = 10 * 60_000

export interface ChangesMemoryShape {
  /**
   * The slice whole, as `Vcs.changes` answers it. `reuse` says the caller may be answered
   * from a kept read; a range between two commits always may.
   */
  readonly slice: (range: ChangeRange, reuse: boolean) => Effect.Effect<Changes, GitFailed>
}

export class ChangesMemory extends Context.Tag("app/ChangesMemory")<
  ChangesMemory,
  ChangesMemoryShape
>() {}

interface Held {
  readonly until: number
  readonly changes: Changes
}

/** What a range is kept under: the two shas, or the checkout a moving slice is read from. */
const keyOf = (range: ChangeRange): string =>
  ChangeRange.$match(range, {
    Branch: (r) => `branch ${r.worktree.path}`,
    Commits: (r) => `commits ${r.from}..${r.to}`,
    Uncommitted: (r) => `uncommitted ${r.worktree.path}`,
  })

/** The map with `key` newest and the oldest dropped past `KEPT` — insertion order is the
 *  eviction policy, as in `details.ts`. */
const keeping = (
  all: ReadonlyMap<string, Held>,
  key: string,
  entry: Held,
): ReadonlyMap<string, Held> => {
  const next = new Map(all)
  next.delete(key)
  next.set(key, entry)
  for (const oldest of next.keys()) {
    if (next.size <= KEPT) break
    next.delete(oldest)
  }
  return next
}

export const ChangesMemoryLayer: Layer.Layer<ChangesMemory, never, Vcs> = Layer.effect(
  ChangesMemory,
  Effect.gen(function* () {
    const vcs = yield* Vcs
    const held = yield* Ref.make<ReadonlyMap<string, Held>>(new Map())

    const slice = (range: ChangeRange, reuse: boolean): Effect.Effect<Changes, GitFailed> =>
      Effect.gen(function* () {
        const key = keyOf(range)
        const now = yield* Clock.currentTimeMillis
        const fixed = range._tag === "Commits"
        const kept = (yield* Ref.get(held)).get(key)
        if ((reuse || fixed) && kept !== undefined && kept.until > now) return kept.changes
        const changes = yield* vcs.changes(range)
        const until = now + (fixed ? FIXED_MS : MOVING_MS)
        yield* Ref.update(held, (all) => keeping(all, key, { until, changes }))
        return changes
      })

    return { slice }
  }),
)
