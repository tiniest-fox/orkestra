/** The `stream` slice's route: every append the engine makes, as it lands. */

import { Schema } from "effect"
import { ENGINE_FRAME_TAGS, EngineFrameDto as EngineFrameSchema } from "@orkestra/shared/dto/stream"
import { session, url } from "./http"
import { pageSeen, watchPageSeen } from "./seen"
import type { EngineFrameDto } from "./types"

/**
 * `Either` rather than `Sync` for the stream, and the difference is where the failure
 * can go.
 *
 * A `queryFn` reports a bad response by throwing, which is why every other decoder in
 * `api/` is `Sync`. A frame arrives inside an `EventSource` listener, where a throw is unhandled
 * — it reaches no promise and no error boundary, so the frame would simply vanish and
 * the stream would carry on looking healthy. This hands the failure back as a value
 * instead, and the caller decides.
 */
const decodeFrame = Schema.decodeUnknownEither(EngineFrameSchema)

/** `EventSource.CLOSED`: the source will not reconnect by itself. */
const CLOSED = 2

/**
 * One connection to `GET /api/stream`. Every append the engine makes, as it lands.
 *
 * Returns the close. An `EventSource` whose connection drops reconnects on its own and
 * quotes `Last-Event-ID` for us. One whose request is *refused* — a 401, or a 503 from a
 * host whose engine is still starting — closes for good, and `onClosed` says so.
 *
 * **Listeners are per event name, not a single `onmessage`.** The server names each
 * frame after its `_tag`, so `onmessage` — which only fires for unnamed events — would
 * receive nothing at all and the stream would look permanently idle. The names come off
 * the union in `@orkestra/shared` rather than from a list here, because a name missing
 * from such a list is a kind of frame that silently never arrives — which is what
 * happened to `Drive` when the list was hand-written.
 *
 * `onError` is called for a frame this build cannot read *and* for the connection
 * dropping or being refused. It is news rather than an ending.
 *
 * `onOpen` is called each time the connection is made, the first and every reconnection.
 * A reconnection is the one moment the page learns the engine may have changed under it.
 */
export const openEngineStream = (
  onFrame: (frame: EngineFrameDto) => void,
  onError: (error: Error) => void,
  onOpen: () => void,
  onClosed: () => void = () => {},
): (() => void) => {
  const source = new EventSource(url("/api/stream"))
  const receive = (event: MessageEvent<string>): void => {
    const decoded = decodeFrame(JSON.parse(event.data))
    if (decoded._tag === "Left") {
      onError(new Error(`the engine sent a frame this build cannot read: ${decoded.left.message}`))
      return
    }
    onFrame(decoded.right)
  }
  for (const name of ENGINE_FRAME_TAGS) source.addEventListener(name, receive)
  source.addEventListener("error", () => {
    onError(new Error("the stream dropped"))
    if (source.readyState === CLOSED) onClosed()
  })
  source.addEventListener("open", onOpen)
  return () => {
    source.close()
  }
}

/** What `followEngineStream` tells its caller. */
export interface StreamHears {
  readonly onFrame: (frame: EngineFrameDto) => void
  readonly onError: (error: Error) => void
  /**
   * Connected. `missed` is true where frames may have been lost since the last connection: a
   * new `EventSource` quotes no `Last-Event-ID`, so the engine cannot replay them.
   */
  readonly onOpen: (missed: boolean) => void
  /** The session is refused. The stream stays closed for as long as it is. */
  readonly onRefused: () => void
}

/** The first and the longest wait before a refused stream is opened again. It doubles between. */
const FIRST_WAIT_MS = 1_000
const LONGEST_WAIT_MS = 30_000

/**
 * The engine's stream, open while the page is seen and closed while it is not —
 * `api/seen.ts` says why. Returns the unsubscribe.
 *
 * **A refused attempt is made again after a growing wait**, since a host answers 503 until
 * the engine it is starting is up. An `EventSource` never says what refused it, so the
 * session is asked first: no stream is opened while the engine refuses the session. The
 * asking goes on, because a login in another tab makes it good again without this page's
 * gate ever unmounting the stream.
 */
export const followEngineStream = ({
  onFrame,
  onError,
  onOpen,
  onRefused,
}: StreamHears): (() => void) => {
  let close: (() => void) | undefined
  let waiting: ReturnType<typeof setTimeout> | undefined
  let wait = FIRST_WAIT_MS
  let first = true
  // Moves each time the stream is started or stopped, so a session answer that arrives
  // after the page was hidden opens nothing.
  let round = 0

  const open = (): void => {
    let fresh = !first
    first = false
    close = openEngineStream(
      onFrame,
      onError,
      () => {
        wait = FIRST_WAIT_MS
        onOpen(fresh)
        // This source's own reconnections quote what it last heard.
        fresh = false
      },
      retryLater,
    )
  }
  const retryLater = (): void => {
    close = undefined
    waiting = setTimeout(() => void retry(round), wait)
    wait = Math.min(wait * 2, LONGEST_WAIT_MS)
  }
  const retry = async (asked: number): Promise<void> => {
    // An engine that could not be asked has refused nothing.
    const admitted = await session().catch(() => true)
    if (asked !== round) return
    if (admitted) {
      open()
      return
    }
    onRefused()
    retryLater()
  }
  const start = (): void => {
    round += 1
    wait = FIRST_WAIT_MS
    open()
  }
  const stop = (): void => {
    round += 1
    clearTimeout(waiting)
    close?.()
    close = undefined
  }

  if (pageSeen()) start()
  const unwatch = watchPageSeen((seen) => {
    if (seen) start()
    else stop()
  })
  return () => {
    unwatch()
    stop()
  }
}
