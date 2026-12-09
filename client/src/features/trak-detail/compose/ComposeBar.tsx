/**
 * The Compose tab's bar: where a person asks the trak's composer something while a step
 * runs, beside the step tab's bar, which talks to the step.
 *
 * **The field is drawn and shut.** The engine has no turn yet that answers a message to
 * the composer outside its own gates, so the field is the shape it will have and says so;
 * nothing here sends. It is `ChatBar` itself rather than a lookalike, so nothing moves
 * when it opens.
 *
 * **The presses beside it are live.** Approve where a prose reply took it off its card,
 * File it and Recompose act on the trak, not on the text, and a gate, a failure or a stuck
 * trak owes them whichever tab is open — so they stand beside this field as they stand
 * beside the step's, with the sentence a refused one leaves.
 */

import type { ReactNode } from "react"
import ChatBar from "../../../components/ChatBar"
import BreakOut from "../chat-bar/BreakOut"
import type { Recomposing } from "../chat-bar/useRecompose"
import type { Approval } from "../useApprove"
import type { Filing } from "../useFile"

const ComposeBar = ({
  approving,
  filing,
  recomposing,
  phone,
}: {
  readonly approving: Approval | undefined
  readonly filing: Filing | undefined
  readonly recomposing: Recomposing | undefined
  /** `usePhone`'s answer, for the break-out cluster — `BreakOut`. */
  readonly phone: boolean
}): ReactNode => (
  <ChatBar
    id="compose-bar"
    label="Ask the composer"
    value=""
    onChange={() => undefined}
    onSend={() => undefined}
    placeholder="Ask the composer… — not open yet"
    sendLabel="Ask the composer"
    disabled
    said={approving?.said ?? filing?.said}
    beside={
      <BreakOut approving={approving} filing={filing} recomposing={recomposing} phone={phone} />
    }
  />
)

export default ComposeBar
