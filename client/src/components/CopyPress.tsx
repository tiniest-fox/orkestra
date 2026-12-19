/**
 * A press that copies one string the caller already holds — an agent's message as it was
 * written, or a fence's contents — never what the page drew from it.
 *
 * **Always drawn, never on hover**: a phone has no hover, and a press that appears only
 * under a pointer is a press a phone never gets. It is `Button`'s ghost square, so it
 * takes the 44px touch floor below the breakpoint from there.
 *
 * After a press the glyph says what happened for two seconds — a check, or a warning
 * where nothing reached the clipboard — and so does the label a screen reader reads.
 */

import type { ReactNode } from "react"
import { Check, Copy, TriangleAlert } from "lucide-react"
import { useCopy } from "../hooks/useCopy"
import Button from "./Button"

const CopyPress = ({
  text,
  what,
}: {
  readonly text: string
  /** What the press copies, in the words its label uses: "message", "code". */
  readonly what: string
}): ReactNode => {
  const { state, copy } = useCopy(text)
  const [icon, label] =
    state === "copied"
      ? [Check, `Copied the ${what}`]
      : state === "failed"
        ? [TriangleAlert, `Could not copy the ${what}`]
        : [Copy, `Copy ${what}`]
  return <Button variant="ghost" size="sm" icon={icon} aria-label={label} onClick={copy} />
}

export default CopyPress
