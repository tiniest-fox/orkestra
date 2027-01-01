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
// **Bounded by size and by time, and nothing durable.** An entry is a whole slice, up to
// the parser's caps, so what is held is the last few that fit `BUDGET_BYTES` together. A
// slice over the budget by itself is still held, alone: its cards each ask for their own
// lines, and without it each would cost a whole `git diff`. So the bound is the budget, or
// one slice where that slice is larger. Each entry leaves on a timer that needs no further
// request, since the tab that asked may be closed.
//
// The timers are fibers in the layer's scope, so they end with the engine. They are not
// work: the rest report does not count them, and a host may stop an engine that has some.

import { Context, Effect, FiberMap, Layer, Ref } from "effect"
import { ChangeRange, type Changes } from "../vcs/index.js"
import type { GitFailed } from "../vcs/types/errors.js"
import { Vcs } from "../vcs/ports/vcs.js"

/** How many slices are held at once: the slices a few open tabs are showing. */
const KEPT = 8

/** How much estimated heap the held slices may take together. A host runs several engines
 *  inside one memory limit, so this is a small part of what one engine may use. */
const BUDGET_BYTES = 32 * 1024 * 1024

/** How long a slice that can move is held after git was read — two polls of the uncommitted
 *  slice. It bounds staleness, so a read from memory never extends it. */
const MOVING_MS = 30_000

/** How long a range between two commits is held after its last read. The range cannot go
 *  stale, so this bounds memory alone and each read starts it again. */
const FIXED_IDLE_MS = 60_000

/**
 * What a slice costs in V8 heap beside its characters. A line is an object, its slot in the
 * array and its text's header, which is most of what a short line takes. Set to err high: an
 * estimate that is low lets the engine hold more than the budget.
 */
const LINE_BYTES = 112
const HUNK_BYTES = 256
const FILE_BYTES = 256

/** What the memory holds at one moment. */
export interface HeldChanges {
  readonly slices: number
  /** The estimated heap bytes the slices take together: the figure the budget is held to. */
  readonly bytes: number
}

export interface ChangesMemoryShape {
  /**
   * The slice whole, as `Vcs.changes` answers it. `reuse` says the caller may be answered
   * from a kept read; a range between two commits always may.
   */
  readonly slice: (range: ChangeRange, reuse: boolean) => Effect.Effect<Changes, GitFailed>
  /**
   * What is held now, without changing it: no timer starts again, no slice moves in the
   * eviction order and git is not read. A read of a slice that misses cannot tell one that
   * was released from one that only expired, and this can.
   */
  readonly held: Effect.Effect<HeldChanges>
}

export class ChangesMemory extends Context.Tag("app/ChangesMemory")<
  ChangesMemory,
  ChangesMemoryShape
>() {}

interface Held {
  readonly changes: Changes
  /** The estimated heap `changes` takes. */
  readonly bytes: number
}

/** What a range is kept under: the two shas, or the checkout a moving slice is read from. */
const keyOf = (range: ChangeRange): string =>
  ChangeRange.$match(range, {
    Branch: (r) => `branch ${r.worktree.path}`,
    Commits: (r) => `commits ${r.from}..${r.to}`,
    Uncommitted: (r) => `uncommitted ${r.worktree.path}`,
  })

/**
 * The slice with every string copied, and the heap the copy is estimated to take.
 *
 * **Copied because the parser's strings are slices of the output git's patch arrived in**,
 * and V8 keeps a whole piece of that output alive behind any one of them. Kept as parsed, a
 * slice of a few lines would also hold text of files whose lines were left out of it, which
 * no estimate made from its lines could see.
 */
const detached = (parsed: Changes): Held => {
  let bytes = 0
  const copied = (text: string): string => {
    const utf8 = Buffer.from(text)
    // V8 stores two bytes a character once any character needs them.
    bytes += utf8.length === text.length ? text.length : text.length * 2
    return utf8.toString()
  }
  const files = parsed.files.map((file) => {
    bytes += FILE_BYTES
    return {
      ...file,
      path: copied(file.path),
      ...(file.oldPath === undefined ? {} : { oldPath: copied(file.oldPath) }),
      hunks: file.hunks.map((hunk) => {
        bytes += HUNK_BYTES + hunk.lines.length * LINE_BYTES
        return {
          ...hunk,
          heading: copied(hunk.heading),
          lines: hunk.lines.map((line) => ({ ...line, text: copied(line.text) })),
        }
      }),
    }
  })
  return { changes: { ...parsed, files }, bytes }
}

/** The estimated heap the held slices take together. */
const bytesOf = (all: ReadonlyMap<string, Held>): number =>
  [...all.values()].reduce((sum, { bytes }) => sum + bytes, 0)

/** The map with `key` newest, and the oldest dropped until the rest fit both limits —
 *  insertion order is the eviction policy, as in `details.ts`. The newest always stays. */
const keeping = (
  all: ReadonlyMap<string, Held>,
  key: string,
  entry: Held,
): ReadonlyMap<string, Held> => {
  const next = new Map(all)
  next.delete(key)
  next.set(key, entry)
  let total = bytesOf(next)
  for (const [oldest, { bytes }] of next) {
    if (oldest === key || (next.size <= KEPT && total <= BUDGET_BYTES)) break
    next.delete(oldest)
    total -= bytes
  }
  return next
}

/** The map without `key`. */
const releasing = (all: ReadonlyMap<string, Held>, key: string): ReadonlyMap<string, Held> => {
  const next = new Map(all)
  next.delete(key)
  return next
}

export const ChangesMemoryLayer: Layer.Layer<ChangesMemory, never, Vcs> = Layer.scoped(
  ChangesMemory,
  Effect.gen(function* () {
    const vcs = yield* Vcs
    const held = yield* Ref.make<ReadonlyMap<string, Held>>(new Map())
    const timers = yield* FiberMap.make<string>()

    /** Starts the time of what is under `key`, ending the timer already running there. The
     *  timer names the key alone, so one whose entry was dropped for space keeps no slice. */
    const releaseAfter = (key: string, ms: number) =>
      FiberMap.run(
        timers,
        key,
        Effect.zipRight(
          Effect.sleep(ms),
          Ref.update(held, (all) => releasing(all, key)),
        ),
      )

    /**
     * The timer first, so the one a replaced entry left is interrupted, and can release nothing,
     * before its key holds the new entry. Uninterruptible, so a dropped request cannot give the
     * old entry the new time.
     */
    const keep = (key: string, entry: Held, ms: number) =>
      Effect.uninterruptible(
        Effect.zipRight(
          releaseAfter(key, ms),
          Ref.update(held, (all) => keeping(all, key, entry)),
        ),
      )

    const slice = (range: ChangeRange, reuse: boolean): Effect.Effect<Changes, GitFailed> =>
      Effect.gen(function* () {
        const key = keyOf(range)
        const fixed = range._tag === "Commits"
        const kept = (yield* Ref.get(held)).get(key)
        if ((reuse || fixed) && kept !== undefined) {
          if (fixed) yield* releaseAfter(key, FIXED_IDLE_MS)
          return kept.changes
        }
        const entry = detached(yield* vcs.changes(range))
        yield* keep(key, entry, fixed ? FIXED_IDLE_MS : MOVING_MS)
        return entry.changes
      })

    return {
      slice,
      held: Effect.map(Ref.get(held), (all) => ({ slices: all.size, bytes: bytesOf(all) })),
    }
  }),
)
