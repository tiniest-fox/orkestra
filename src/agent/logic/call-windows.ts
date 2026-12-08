// logic: which snapshots say what one call changed, from the hook log around each call.

import type { CallAttribution, CallMark, TreePair } from "../types/call-window.js"
import type { CallChange } from "../types/provider-event.js"

/**
 * One call's window, as positions in the hook log: from its `before` mark to its `after`
 * mark. A call with no `after` — a command that failed, which Claude runs no after-hook
 * for — ends where the engine read its outcome, and one with neither is still running.
 */
interface CallWindow {
  readonly call: string
  readonly start: number
  readonly end: number
  readonly before: string | undefined
  readonly after: string | undefined
  readonly background: boolean
  readonly hooked: CallChange | undefined
}

const windowsOf = (
  marks: readonly CallMark[],
  endedAt: ReadonlyMap<string, number>,
): readonly CallWindow[] => {
  const byCall = new Map<string, CallWindow>()
  marks.forEach((mark, at) => {
    const id = mark.call.call
    const seen = byCall.get(id)
    if (mark.at === "before" && seen === undefined) {
      byCall.set(id, {
        call: id,
        start: at,
        end: endedAt.get(id) ?? Number.POSITIVE_INFINITY,
        before: mark.tree,
        after: undefined,
        background: mark.call.background,
        hooked: undefined,
      })
    } else if (mark.at === "after" && seen !== undefined) {
      byCall.set(id, {
        ...seen,
        end: Math.min(at, seen.end),
        after: mark.tree,
        background: seen.background || mark.call.background,
        hooked: mark.call.change,
      })
    }
  })
  return [...byCall.values()]
}

/**
 * The windows that overlap `call`'s, directly or through one another, in the order they
 * started. Two windows overlap where one started before the other ended; a call that
 * starts once another has been answered does not overlap it.
 */
const overlapSetOf = (
  windows: readonly CallWindow[],
  call: string,
): readonly CallWindow[] | undefined => {
  let set: CallWindow[] = []
  let reach = Number.NEGATIVE_INFINITY
  for (const w of [...windows].sort((a, b) => a.start - b.start)) {
    if (w.start >= reach && set.some((s) => s.call === call)) return set
    if (w.start >= reach) set = []
    set.push(w)
    reach = Math.max(reach, w.end)
  }
  return set.some((s) => s.call === call) ? set : undefined
}

const pairOf = (from: string | undefined, to: string | undefined): TreePair | undefined =>
  from === undefined || to === undefined ? undefined : { from, to }

/**
 * The span of an overlapping set, once every call in it has ended: the first call's
 * snapshot before to the last-ending call's snapshot after. Counted once, it is what the
 * set changed together, whichever call wrote it.
 */
const sharedOf = (set: readonly CallWindow[]): CallAttribution["shared"] => {
  const [first] = set
  if (first === undefined || set.some((w) => !Number.isFinite(w.end))) return undefined
  const last = set.reduce((a, b) => (b.end > a.end ? b : a), first)
  const pair = pairOf(first.before, last.after)
  return pair === undefined ? undefined : { ...pair, key: first.start }
}

/**
 * What the hook log says about the answered call `call`. `endedAt` is where in the log
 * the engine read each answered call's outcome, which ends a window its after-hook never
 * closed. `undefined` for a call no hook ran for.
 *
 * **A call that overlapped another gets no pair of its own**, because no snapshot can
 * split what two calls wrote at once; the set's `shared` pair carries it instead. **A
 * background command gets none either**: it answers at once and goes on writing, so its
 * own pair holds only what it wrote before it answered.
 */
export const attributeCall = (
  marks: readonly CallMark[],
  endedAt: ReadonlyMap<string, number>,
  call: string,
): CallAttribution | undefined => {
  const set = overlapSetOf(windowsOf(marks, endedAt), call)
  const self = set?.find((w) => w.call === call)
  if (set === undefined || self === undefined) return undefined
  if (set.length > 1) {
    return { hooked: self.hooked, own: undefined, overlapped: true, shared: sharedOf(set) }
  }
  const own = self.background ? undefined : pairOf(self.before, self.after)
  return { hooked: self.hooked, own, overlapped: false, shared: undefined }
}
