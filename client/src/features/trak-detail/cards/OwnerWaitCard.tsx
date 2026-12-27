/**
 * A step waiting on its trak's owner, or a goal's composer on the goal's, as anyone but the owner sees it — the other face of
 * `ServerRequestCard`.
 *
 * **Neutral, and it says no more than the log does.** The log's `OwnerAsked` names no
 * server and quotes no reason, and this card holds to that: whose answer the trak or goal waits on,
 * in one sentence, and nothing about what was asked. A server, a reason or a sign-in here
 * would tell somebody what the owner has not connected. It has no presses, since only the
 * owner may answer.
 */

import type { ReactNode } from "react"
import { Hourglass } from "lucide-react"
import CardShell from "./CardShell"
import type { ServerAsker } from "./ServerRequestCard"

const OwnerWaitCard = ({
  owner,
  asker,
}: {
  readonly owner: string
  readonly asker: ServerAsker
}): ReactNode => (
  <CardShell icon={Hourglass} tone="neutral" head={`Waiting on ${owner}`}>
    <p className="text-sm text-fg-muted">
      {asker === "step" ? "This step" : "The composer"} asked {owner} something only they can
      answer, and carries on once they do.
    </p>
  </CardShell>
)

export default OwnerWaitCard
