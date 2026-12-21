/**
 * The press that is a way through, in the tone of what it answers: a quiet button's plate
 * and edge with the tone's ink. `GitNotice` draws a problem's fix with it, and the card's
 * `origin/HEAD` plate draws Set from origin with it, so the two read as the same press.
 *
 * **Drawn here rather than as a `Button`**, because the round settled it in the problem's
 * tone and no variant carries one. `busy` is the press running: a spinner in place of its
 * glyph, its running words, and disabled.
 */

import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { Loader2 } from "lucide-react"
import type { Tone } from "../../../format/tone"
import { toneInk } from "../../../format/tone"

/** The look alone, for a press `BlockedDoor` draws. */
export const fixLook = (tone: Tone, tap: boolean): string =>
  `inline-flex shrink-0 items-center gap-1.5 rounded-control border border-border bg-surface font-medium whitespace-nowrap transition-colors ${
    tap ? "h-11 px-4 text-base" : "h-7 px-2.5 text-sm"
  } ${toneInk[tone]}`

const GitFixPress = ({
  glyph: Glyph,
  label,
  tone,
  tap,
  disabled,
  busy,
  onClick,
}: {
  readonly glyph: LucideIcon
  readonly label: string
  readonly tone: Tone
  /** The phone's size: the 44px floor. */
  readonly tap: boolean
  readonly disabled: boolean
  /** Running now, and what it says while it runs. */
  readonly busy: string | undefined
  readonly onClick: () => void
}): ReactNode => {
  const Shown = busy === undefined ? Glyph : Loader2
  return (
    <span className="flex">
      <button
        type="button"
        disabled={disabled || busy !== undefined}
        onClick={onClick}
        className={`${fixLook(tone, tap)} hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-45`}
      >
        <Shown
          size={tap ? 16 : 13}
          aria-hidden
          className={busy === undefined ? "" : "animate-spin"}
        />
        {busy ?? label}
      </button>
    </span>
  )
}

export default GitFixPress
