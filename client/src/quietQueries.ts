/**
 * Hold every query while nobody can see the page, or while its engine is still starting —
 * `api/seen.ts` says why. Called once, by `main.tsx`, before anything is mounted.
 *
 * TanStack asks two managers before it sends, and it takes both:
 *
 *   · **focus** stops the intervals and the retries. Left alone it reads the document's
 *     visibility, so a frame its host has hidden would go on polling;
 *   · **online** stops everything else that starts a query — an invalidation, a reconnect, a
 *     mount. Such a query is held as `paused` and sent when the page is seen again.
 *
 * Both turning back on is what re-reads the stale queries on screen. A request already sent,
 * a press's included, runs to its end. **A press made while queries are held is held too, and
 * sent on release**, so a control that must not act early has to refuse in its own callback.
 */

import { focusManager, onlineManager } from "@tanstack/react-query"

export const holdQueriesUnseen = (
  seen: () => boolean,
  watch: (onChange: (seen: boolean) => void) => () => void,
): void => {
  focusManager.setEventListener((setFocused) => {
    setFocused(seen())
    return watch(setFocused)
  })
  // Assumed connected until the browser says otherwise, as TanStack's own listener does.
  let connected = true
  onlineManager.setEventListener((setOnline) => {
    const settle = (): void => setOnline(connected && seen())
    const online = (): void => {
      connected = true
      settle()
    }
    const offline = (): void => {
      connected = false
      settle()
    }
    window.addEventListener("online", online)
    window.addEventListener("offline", offline)
    const stop = watch(settle)
    settle()
    return () => {
      window.removeEventListener("online", online)
      window.removeEventListener("offline", offline)
      stop()
    }
  })
}
