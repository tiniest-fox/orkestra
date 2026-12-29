/**
 * Whether anybody can see this page, which is whether it may send its engine anything.
 *
 * A host stops an idle project's engine and starts it again when a request for the project
 * arrives, so a request from a page nobody is looking at wakes an engine for nobody. Two
 * things hide a page, and neither shows in the other's answer: the document, behind another
 * tab or a locked phone; and the host's page, which hides a frame whose project is not
 * selected while the document inside still reads `visible` — `frameShown`.
 *
 * A visible page that nobody touches is seen.
 */

import { frameShown, watchFrameShown } from "./frame"

export const pageSeen = (): boolean => document.visibilityState !== "hidden" && frameShown()

/** Call `onChange` each time `pageSeen` changes its answer. Returns the unsubscribe. */
export const watchPageSeen = (onChange: (seen: boolean) => void): (() => void) => {
  let last = pageSeen()
  const moved = (): void => {
    const next = pageSeen()
    if (next === last) return
    last = next
    onChange(next)
  }
  document.addEventListener("visibilitychange", moved)
  const stop = watchFrameShown(moved)
  return () => {
    document.removeEventListener("visibilitychange", moved)
    stop()
  }
}
