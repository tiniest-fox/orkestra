// logic: which snapshots say what one call changed, from the hook log around each call.

import type { CallAttribution, CallMark, TreePair } from "../types/call-window.js"
import type { CallChange } from "../types/provider-event.js"

/**
 * One call's window, as positions in the hook log: from its `opened` mark, written as the
 * hook before it starts and ahead of its snapshot, to its `after` mark. A call with no
 * `after` — a command that failed, which Claude runs no after-hook for — ends where the
 * engine read its outcome, and one with neither is still running. `beforeAt` is where its
 * snapshot before was logged, which is later than `start` by the length of the scan.
 */
interface CallWindow {
  readonly call: string
  readonly start: number
  readonly end: number
  readonly before: string | undefined
  readonly beforeAt: number
  readonly after: string | undefined
  readonly background: boolean
  readonly hooked: CallChange | undefined
}

const opening = (mark: CallMark, at: number, endedAt: ReadonlyMap<string, number>): CallWindow => ({
  call: mark.call.call,
  start: at,
  end: endedAt.get(mark.call.call) ?? Number.POSITIVE_INFINITY,
  before: undefined,
  beforeAt: Number.POSITIVE_INFINITY,
  after: undefined,
  background: mark.call.background,
  hooked: undefined,
})

/**
 * The windows the marks describe. A `before` with no `opened` ahead of it opens its window
 * where it stands, which is late by the scan; nothing the hooks write today produces one.
 */
const windowsOf = (
  marks: readonly CallMark[],
  endedAt: ReadonlyMap<string, number>,
): readonly CallWindow[] => {
  const byCall = new Map<string, CallWindow>()
  marks.forEach((mark, at) => {
    const id = mark.call.call
    const seen = byCall.get(id) ?? (mark.at === "after" ? undefined : opening(mark, at, endedAt))
    if (seen === undefined) return
    if (mark.at === "opened") byCall.set(id, seen)
    else if (mark.at === "before") byCall.set(id, { ...seen, before: mark.tree, beforeAt: at })
    else {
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
 * The span of an overlapping set, once every call in it has ended: the snapshot before
 * that was logged first to the last-ending call's snapshot after. Counted once, it is what
 * the set changed together, whichever call wrote it.
 *
 * **From the first snapshot logged, not the first call opened.** A call writes only once
 * its own snapshot before is logged, so the first one logged was finished before any call
 * in the set wrote. The first call to open may still be scanning while another writes,
 * and its tree can already hold that write.
 */
const sharedOf = (set: readonly CallWindow[]): CallAttribution["shared"] => {
  const [first] = set
  if (first === undefined || set.some((w) => !Number.isFinite(w.end))) return undefined
  const clean = set.reduce((a, b) => (b.beforeAt < a.beforeAt ? b : a), first)
  const last = set.reduce((a, b) => (b.end > a.end ? b : a), first)
  const pair = pairOf(clean.before, last.after)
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
