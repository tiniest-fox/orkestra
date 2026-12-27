/**
 * The send at the foot of a desk's box — a finished trak's, which goes to its Orchestrator,
 * and a goal's, which goes to its composer.
 */

import type { ReactNode } from "react"
import { MessageSquarePlus } from "lucide-react"
import Button from "../../../../components/Button"
import { pickedBase, reentryBody } from "../../pull-request/picks/reentryBody"
import type { Picked } from "../../pull-request/picks/reentryBody"
import type { BoxWords } from "../finished"
import type { Changes } from "./useReenter"

/**
 * The box's send, and its way out — at the box's own foot.
 *
 * The body is composed off the same list and sentence the box draws, as `AskMore`'s is. Blank is what turns the press off. **The way out is *Clear*, and only with
 * something ticked**: the box stays open whatever is typed, so with nothing ticked there is
 * nothing for a press to shut.
 */
const SendPress = ({
  words,
  changes,
  picked,
  onClear,
}: {
  readonly words: BoxWords
  readonly changes: Changes
  readonly picked: readonly Picked[]
  readonly onClear: () => void
}): ReactNode => {
  const body = reentryBody(picked, changes.what)
  return (
    <span className="flex gap-2">
      <Button
        variant="quiet"
        icon={MessageSquarePlus}
        busy={changes.isPending}
        disabled={changes.disabled || body === ""}
        onClick={() => {
          changes.send(body, pickedBase(picked))
        }}
      >
        {words.send}
      </Button>
      {picked.length > 0 && (
        <Button variant="ghost" onClick={onClear}>
          Clear
        </Button>
      )}
    </span>
  )
}

export default SendPress
