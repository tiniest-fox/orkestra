/**
 * Who a cached answer was asked for: the person a host named when its request was sent, and
 * the clearing marker of that moment (`api/trakListCopy.ts`). The remembered trak list saves
 * an answer only while both are still the current ones.
 *
 * **Recorded at the send, because an arrival says neither.** A request can be answered after
 * the person changed or the copies were cleared, and the query cache keeps an answer longer
 * than the page that asked for it stays mounted. Nothing here reads a clock.
 *
 * **Kept against the cached object itself**, so the record lasts as long as the answer does
 * and lands with it. TanStack caches a merge of the old answer and the new one rather than
 * what `queryFn` returned, so `shareAsked` is what moves the record on to that merge.
 */

import { replaceEqualDeep } from "@tanstack/react-query"
import { clearingMarker } from "./api/trakListCopy"

interface Asked {
  readonly person: string | undefined
  readonly clearing: string | undefined
}

const records = new WeakMap<object, Asked>()

const recordOf = (answer: unknown): Asked | undefined =>
  typeof answer === "object" && answer !== null ? records.get(answer) : undefined

/**
 * Who a host names now — one person for the whole page. Held here rather than closed over by
 * a query, because a retry goes out long after its query began.
 */
let named: string | undefined

export const namePerson = (person: string | undefined): void => {
  named = person
}

/** `read`, with each answer recorded as asked for whoever is named as it is sent. */
export const askedAs =
  <A extends object>(read: () => Promise<A>) =>
  async (): Promise<A> => {
    const asked: Asked = { person: named, clearing: clearingMarker() }
    const answer = await read()
    records.set(answer, asked)
    return answer
  }

/** TanStack's own `structuralSharing`, and the new answer's record on what it makes. */
export const shareAsked = (held: unknown, answer: unknown): unknown => {
  const shared: unknown = replaceEqualDeep(held, answer)
  const asked = recordOf(answer)
  if (asked !== undefined && typeof shared === "object" && shared !== null)
    records.set(shared, asked)
  return shared
}

/** Whether `answer` was asked for `person`, with no clearing since. */
export const isAskedFor = (answer: object, person: string): boolean => {
  const asked = records.get(answer)
  return asked?.person === person && asked.clearing === clearingMarker()
}
