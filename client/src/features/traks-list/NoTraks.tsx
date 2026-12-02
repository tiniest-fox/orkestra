import type { ReactNode } from "react"
import { Inbox, KeyRound } from "lucide-react"
import Button from "../../components/Button"
import EmptyState from "../../components/EmptyState"
import type { StartBlock } from "../../slots"

/**
 * The list with nothing live and nothing put away.
 *
 * **Where a host has turned a door off, it is the host's way to turn it back on**: the
 * ordinary sentence sends the person to New Trak, which would not open. Either door counts —
 * public cannot say which is off, since only the host's words may — and the title is the one
 * thing here in public's words, and says nothing about why.
 */
const NoTraks = ({ off }: { readonly off: StartBlock | undefined }): ReactNode =>
  off === undefined ? (
    <EmptyState icon={Inbox} title="No traks yet">
      A trak is one piece of work, driven from a description to a commit. Press New Trak to start
      one.
    </EmptyState>
  ) : (
    <EmptyState
      tone="waiting"
      icon={KeyRound}
      title="No traks yet"
      action={
        <Button href={off.action.href} icon={KeyRound}>
          {off.action.label}
        </Button>
      }
    >
      {off.sentence}
    </EmptyState>
  )

export default NoTraks
