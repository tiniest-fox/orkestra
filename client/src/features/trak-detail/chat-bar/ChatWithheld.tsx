/**
 * What stands in the chat bar's place for a viewer the bar would not serve: a watcher, who
 * may not chat at all, and an ask holder at a trak at rest, where what is typed goes through
 * `/reenter` and the engine takes that from a driver alone. One sentence saying who can,
 * because a missing bar with nothing in its place reads as a page that failed to load.
 *
 * **It pays the home indicator's inset, as the bar does** (`pb-foot`) — `DrawerPane` names
 * every payer.
 */

import type { ReactNode } from "react"
import { Eye, Moon } from "lucide-react"

const ChatWithheld = ({
  why,
  owner,
  drivers,
}: {
  /** `watch` for a watcher; `rest` for an ask holder at a trak at rest. */
  readonly why: "watch" | "rest"
  /** The owner's login, which a watcher is told to ask. */
  readonly owner: string | undefined
  /** Everyone who may open it again, as a line names them — `@maya or @jun`. */
  readonly drivers: string
}): ReactNode => (
  <footer className="flex shrink-0 items-start gap-2 border-t border-border bg-surface px-4 pt-3 pb-foot text-sm text-fg-muted">
    {why === "watch" ? (
      <Eye size={13} aria-hidden className="mt-0.5 shrink-0 text-fg-subtle" />
    ) : (
      <Moon size={13} aria-hidden className="mt-0.5 shrink-0 text-fg-subtle" />
    )}
    {why === "watch" ? (
      <p className="min-w-0 flex-1">
        You&rsquo;re a Watcher on{" "}
        {owner === undefined ? (
          "this"
        ) : (
          <strong className="font-semibold text-fg">@{owner}&rsquo;s</strong>
        )}{" "}
        trak. To chat with the agent, ask them to make you Can ask.
      </p>
    ) : (
      <p className="min-w-0 flex-1">
        This trak is at rest. A driver can open it again — {drivers}.
      </p>
    )}
  </footer>
)

export default ChatWithheld
