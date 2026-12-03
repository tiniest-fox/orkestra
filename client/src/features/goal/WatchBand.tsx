/**
 * A watcher's foot under the Chat tab, in the chat bar's place: whose goal it is, and that
 * chatting with the composer is the owner's to grant. The at-rest foot's shape, paying the
 * bottom inset as the bar does.
 */

import { Eye } from "lucide-react"
import type { ReactNode } from "react"

const WatchBand = ({ owner }: { readonly owner: string | undefined }): ReactNode => (
  <footer className="flex shrink-0 items-center gap-2 border-t border-border bg-surface px-4 pt-3 pb-foot text-sm text-fg-subtle">
    <Eye size={13} aria-hidden className="shrink-0" />
    <span className="min-w-0 flex-1">
      {owner === undefined ? (
        "You're watching this goal."
      ) : (
        <>
          You're watching <strong className="font-semibold text-fg">@{owner}</strong>'s goal.
        </>
      )}{" "}
      To chat with the composer, ask them to let you ask.
    </span>
  </footer>
)

export default WatchBand
