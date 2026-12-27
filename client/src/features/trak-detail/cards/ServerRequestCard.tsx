/**
 * A step asking its trak's owner, or a goal's composer asking the goal's, to connect an MCP
 * server the host offers and the owner has not connected, such as Slack.
 *
 * **The permission card's sibling, and laid out the same way**: the header names the
 * server, the agent's reason is the whole body, and the answers are a footer row under it,
 * so the eye passes the reason on the way to them. Nothing in the body says the server is
 * not connected; the header and the footer's question carry that.
 *
 * **Only the owner is ever shown this card.** The engine hands the server and the reason to
 * the owner's reads alone; anyone else's wire carries an ordinary question wait, which the
 * page draws as it draws every other one.
 *
 * Answered, the card is read later in the transcript: the header goes neutral, the reason is
 * dropped, and the footer is one line saying which way it went.
 */

import type { ReactNode } from "react"
import { Check, Plug, X } from "lucide-react"
import Markdown from "../../../components/Markdown"
import CardShell from "./CardShell"

/** The request, as `ServerRequestDto` and `GoalServerRequestDto` carry it to the owner. */
export interface ServerRequest {
  readonly server: string
  readonly reason: string
}

/** Who asked, which is also how long a server carried on without stays unavailable. */
export type ServerAsker = "step" | "goal"

const Verdict = ({
  server,
  asker,
  connected,
}: {
  readonly server: string
  readonly asker: ServerAsker
  readonly connected: boolean
}): ReactNode =>
  connected ? (
    <span className="flex items-center gap-1.5 text-sm text-tone-good">
      <Check size={13} className="shrink-0" /> Connected — the session resumed with {server}
    </span>
  ) : (
    <span className="flex items-center gap-1.5 text-sm text-fg-muted">
      <X size={13} className="shrink-0" /> Carried on without it — the session was told {server} is
      unavailable for this {asker}
    </span>
  )

const ServerRequestCard = ({
  request,
  asker,
  actions,
  connected,
}: {
  readonly request: ServerRequest
  readonly asker: ServerAsker
  /** Carry on without it and the host's Connect, at the gate this parks. Built by the page. */
  readonly actions: ReactNode
  /** What the owner answered, once they have: `true` connected, `false` carried on. */
  readonly connected: boolean | undefined
}): ReactNode => (
  <CardShell
    icon={Plug}
    tone={connected === undefined ? "waiting" : "neutral"}
    head={
      connected === undefined ? `Asks to use ${request.server}` : `Asked to use ${request.server}`
    }
  >
    {connected === undefined ? (
      <>
        <div className="min-w-0 text-fg-muted">
          <Markdown>{request.reason}</Markdown>
        </div>
        {actions === undefined ? undefined : (
          // Full-bleed out of the body's padding, as on the permission card, so the hairline
          // reads as the card's foot rather than a rule inside the reason.
          <div className="-mx-3 -mb-3 flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-border px-3 py-2">
            {actions}
          </div>
        )}
      </>
    ) : (
      // Answered, the reason is dropped and the verdict is the whole body: no footer rule,
      // since there is nothing above it to set it apart from.
      <Verdict server={request.server} asker={asker} connected={connected} />
    )}
  </CardShell>
)

export default ServerRequestCard
