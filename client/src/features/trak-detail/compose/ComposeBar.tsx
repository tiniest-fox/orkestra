/**
 * The Orchestrator tab's bar: where a person asks the trak's composer something while a step
 * runs, beside the step tab's bar, which talks to the step.
 *
 * **It sends to the composer, never the step, in every state.** What is typed here is the
 * `compose` action, which the engine routes by where the trak stands: a chat at the
 * composer's own gates, a conversation turn beside anything running, a re-entry at rest. So
 * no custody shuts the field. It is shut, with the reason in it, where the engine would
 * refuse the viewer — `closed`.
 *
 * **The presses beside it are the trak's.** Approve where a prose reply took it off its
 * card, File it and Recompose act on the trak, not on the text, and a gate, a failure or a
 * stuck trak owes them whichever tab is open — so they stand beside this field as they
 * stand beside the step's, with the sentence a refused one leaves.
 */

import type { ReactNode } from "react"
import ChatBar from "../../../components/ChatBar"
import BreakOut from "../chat-bar/BreakOut"
import type { Recomposing } from "../chat-bar/useRecompose"
import type { Approval } from "../useApprove"
import type { Filing } from "../useFile"
import type { Asking } from "./useAskComposer"

const ComposeBar = ({
  asking,
  closed,
  approving,
  filing,
  recomposing,
  phone,
}: {
  readonly asking: Asking
  /** Why the field is shut, in the words it shows; `undefined` where it is open. */
  readonly closed: string | undefined
  readonly approving: Approval | undefined
  readonly filing: Filing | undefined
  readonly recomposing: Recomposing | undefined
  /** `usePhone`'s answer, for the break-out cluster — `BreakOut`. */
  readonly phone: boolean
}): ReactNode => (
  <ChatBar
    id="compose-bar"
    label="Ask the orchestrator"
    value={closed === undefined ? asking.draft : ""}
    onChange={asking.write}
    onSend={asking.send}
    placeholder={closed ?? "Ask the orchestrator…"}
    sendLabel="Ask the orchestrator"
    busy={asking.isPending}
    disabled={closed !== undefined || asking.isPending}
    said={asking.said ?? approving?.said ?? filing?.said}
    beside={
      <BreakOut approving={approving} filing={filing} recomposing={recomposing} phone={phone} />
    }
  />
)

export default ComposeBar
