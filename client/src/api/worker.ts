/**
 * The one file in `client/` that registers `public/sw.js` and hears it: the service worker's
 * half of a notification click.
 *
 * **The worker asks the open page to go somewhere rather than steering it.**
 * `WindowClient.navigate` reloads the page and pushes an entry; a message lets the page
 * route the click by its own back-stack rule (`backStack.ts`). The worker still opens a
 * window itself when none is open.
 */

import { Schema } from "effect"

const OpenMessage = Schema.Struct({
  type: Schema.Literal("orkestra:open"),
  url: Schema.String,
})

const isOpen = Schema.is(OpenMessage)

/**
 * Every URL the worker asks this page to open. Returns the unsubscribe; a browser with no
 * service worker has nothing to hear.
 */
export const watchOpens = (onOpen: (url: string) => void): (() => void) => {
  if (!("serviceWorker" in navigator)) return () => {}
  const container = navigator.serviceWorker
  const listener = (event: MessageEvent<unknown>): void => {
    if (isOpen(event.data)) onOpen(event.data.url)
  }
  container.addEventListener("message", listener)
  // Messages wait until the page says it is listening, which an `addEventListener` does
  // not say by itself.
  container.startMessages()
  return () => {
    container.removeEventListener("message", listener)
  }
}

/**
 * Register the push handlers, so a subscription has a worker to attach to — iOS refuses to
 * subscribe before one is active. The worker caches nothing, so failing to register costs
 * notifications and nothing else, and every failure is ignored: an insecure origin (the
 * `--host` LAN address) rejects here and the app is otherwise fine there.
 *
 * Relative to the page's `<base>`, so under a host's `/p/x/` the worker is `/p/x/sw.js` and
 * its default scope is `/p/x/` — one worker, and one push subscription, per project.
 */
export const registerWorker = async (): Promise<void> => {
  if (!("serviceWorker" in navigator)) return
  try {
    await navigator.serviceWorker.register(new URL("sw.js", document.baseURI))
  } catch {
    // No notifications on this page.
  }
}
