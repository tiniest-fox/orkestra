/**
 * A host's `useProjectStart` for the tier-2 tests of a page drawn before its engine answers:
 * an answer a test sets, which every caller rerenders on. A test file swaps it into `slots`
 * with `vi.mock`, and resets it after each case.
 */

import { useSyncExternalStore } from "react"
import type { ProjectStart } from "./slots"

let answer: ProjectStart | undefined
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Set the host's answer; wrap it in `act` once anything is drawn. */
export const setProjectStart = (start: ProjectStart | undefined): void => {
  answer = start
  for (const listener of listeners) listener()
}

export const useFakeProjectStart = (): ProjectStart | undefined =>
  useSyncExternalStore(subscribe, () => answer)
