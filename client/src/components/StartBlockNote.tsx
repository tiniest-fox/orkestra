import type { ReactNode } from "react"
import { KeyRound, Lock } from "lucide-react"
import type { StartBlock } from "../slots"
import Button from "./Button"

/**
 * Why a start would not run, in the host's words: a lock on the waiting tone, the host's
 * sentence, and its action as a quiet button. What a turned-off door's popover holds, and
 * what New Trak and New Chat draw in place of their field when the chosen choice is blocked.
 *
 * **Every word is the host's.** Public draws the sentence and the label as given and adds
 * nothing about why — it cannot know, and a sentence of its own would be a claim.
 */
const StartBlockNote = ({ block }: { readonly block: StartBlock }): ReactNode => (
  <span className="flex flex-col gap-3 text-left">
    <span className="flex items-start gap-2">
      <Lock size={13} aria-hidden className="mt-0.5 shrink-0 text-tone-waiting" />
      <span className="text-base text-fg">{block.sentence}</span>
    </span>
    <span className="flex justify-end">
      <Button href={block.action.href} size="sm" variant="quiet" icon={KeyRound}>
        {block.action.label}
      </Button>
    </span>
  </span>
)

export default StartBlockNote
