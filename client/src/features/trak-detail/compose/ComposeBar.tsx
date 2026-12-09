/**
 * The Compose tab's bar: where a person asks the trak's composer something while a step
 * runs, beside the step tab's bar, which talks to the step.
 *
 * **Drawn and shut.** The engine has no turn yet that answers a message to the composer
 * outside its own gates, so the field is the shape it will have and says so; nothing here
 * sends. It is `ChatBar` itself rather than a lookalike, so nothing moves when it opens.
 */

import type { ReactNode } from "react"
import ChatBar from "../../../components/ChatBar"

const ComposeBar = (): ReactNode => (
  <ChatBar
    id="compose-bar"
    label="Ask the composer"
    value=""
    onChange={() => undefined}
    onSend={() => undefined}
    placeholder="Ask the composer… — not open yet"
    sendLabel="Ask the composer"
    disabled
  />
)

export default ComposeBar
