/**
 * What is under the header before `/traks/:id` first answers — right after a 202, or any
 * other cold open: a row clicked in the list, a bookmark, a reload. `useTrakDetail` has no
 * `initialData`, so this is the first frame of every visit.
 *
 * **The header and the navigator above it are the page's** (`loadingFor`), because the drawer
 * and its way out have to stay the same elements as the trak arrives, and only elements in
 * the same place do. This whole pane is replaced.
 *
 * **It holds the rail's box with nothing in it**, so the pane does not slide sideways as the
 * marks arrive. The phone has no rail to hold: its row under the tabs is the navigator's.
 *
 * **The chat field has an `id` and a `label` of its own on purpose**, so a test that waits for
 * the loaded one can only find it once the real one has mounted. The step bar's controls answer
 * to the same names in both frames, so wait for the field first.
 *
 * **On a page drawn before its engine answers** the pane ends with the card the list's row
 * tells, against the message box where the loaded pane is held too, and the bars above it are
 * what a short pane cuts. A failed start says so above the box, and the bars give way to when
 * the conversation comes.
 */

import type { ReactNode } from "react"
import ChatBar from "../../components/ChatBar"
import EmptyState from "../../components/EmptyState"
import Rail from "../../components/Rail"
import Skeleton from "../../components/Skeleton"
import StartFailedPanel from "../../components/StartFailedPanel"
import type { EarlyPage } from "../../hooks/useEarlyPage"
import type { Chat } from "./chat-bar/useSendChat"
import EarlyCardView from "./EarlyCardView"
import type { EarlyTrak } from "./earlyTrak"

/** Enough bars to fill the tallest pane; the box cuts what does not fit. */
const BARS = 16

const Conversation = ({
  trak,
  failed,
}: {
  readonly trak: EarlyTrak
  /** The project's name, where its start failed. */
  readonly failed: string | undefined
}): ReactNode => (
  <div className="flex min-h-full shrink-0 flex-col">
    <div className="relative min-h-24 flex-1">
      {failed === undefined ? (
        <div className="absolute inset-0 overflow-hidden">
          <span className="sr-only">Loading the conversation…</span>
          <Skeleton shape="blocks" count={BARS} pulse />
        </div>
      ) : (
        <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-base text-fg-muted">
          The conversation appears here once {failed} starts.
        </p>
      )}
    </div>
    {trak.card !== undefined && (
      <div className="px-4 py-4">
        <EarlyCardView card={trak.card} drives={trak.drives} pulse={failed === undefined} />
      </div>
    )}
  </div>
)

const LoadingPane = ({
  chat,
  phone,
  trak,
  page,
}: {
  readonly chat: Chat
  readonly phone: boolean
  /** What the handed lists know of the trak; `undefined` where they cannot answer. */
  readonly trak: EarlyTrak | undefined
  /** The page drawn before its engine answers; `undefined` for an ordinary one. */
  readonly page: EarlyPage | undefined
}): ReactNode => {
  const failed = page?.stand === "failed" ? page : undefined
  return (
    <div className="flex min-h-0 flex-1">
      {!phone && <Rail />}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Reversed, so a pane too short for the card rests at its end, as the loaded one does. */}
        <div
          className={`min-h-0 flex-1 overflow-y-auto bg-canvas${trak === undefined ? "" : " flex flex-col-reverse"}`}
        >
          {trak === undefined ? (
            <EmptyState shape="blocks" loading />
          ) : (
            <Conversation trak={trak} failed={failed?.name} />
          )}
        </div>
        {failed !== undefined && (
          <div className="shrink-0 bg-canvas px-4 py-2">
            <StartFailedPanel
              name={failed.name}
              reason={failed.failure?.reason}
              output={failed.failure?.output}
            />
          </div>
        )}
        <ChatBar
          id="trak-chat-loading"
          label="Loading the trak…"
          value={chat.draft}
          onChange={chat.write}
          onSend={chat.send}
          placeholder={trak === undefined ? "Loading…" : "Say something…"}
          busy={chat.isPending}
          disabled
          said={chat.said}
          sendLabel="Send"
        />
      </div>
    </div>
  )
}

export default LoadingPane
