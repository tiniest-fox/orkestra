/**
 * Whether this page may send its engine anything: somebody can see it, and its engine is not
 * still starting under it. The one gate `quietQueries.ts` and `followEngineStream` both obey.
 *
 * A host stops an idle project's engine and starts it again when a request for the project
 * arrives, so a request from a page nobody is looking at wakes an engine for nobody. Two
 * things hide a page, and neither shows in the other's answer: the document, behind another
 * tab or a locked phone; and the host's page, which hides a frame whose project is not
 * selected while the document inside still reads `visible` — `frameShown`.
 *
 * A visible page that nobody touches is seen.
 *
 * **A page drawn before its engine answers is held whole** — `holdForStart`, which
 * `hooks/useEarlyPage.ts` calls. It is no part of `frameShown`, since the back stack reads
 * that one and a starting page is shown.
 */

import { frameShown, watchFrameShown } from "./frame"

let held = false
const holdWatchers = new Set<() => void>()

/** Hold everything this page would send while its engine starts, or let it go. */
export const holdForStart = (next: boolean): void => {
  if (next === held) return
  held = next
  for (const watcher of holdWatchers) watcher()
}

export const pageSeen = (): boolean =>
  !held && document.visibilityState !== "hidden" && frameShown()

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
  holdWatchers.add(moved)
  return () => {
    holdWatchers.delete(moved)
    document.removeEventListener("visibilitychange", moved)
    stop()
  }
}
