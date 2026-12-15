/**
 * A write GitHub refused, under whatever head its surface draws: GitHub's own lines first,
 * then the fix line, then the full original text, visible but faded to two lines, growing in
 * place on a press. The direction the person picked in the study's *Faded Tail*.
 *
 * **GitHub's lines are in the text's own ink**, monospace at medium weight, with a `›` in
 * the bad tone on the first — set apart by type rather than by a strip or a plate. The
 * full text is the start of what the engine kept, so it repeats the command echo or
 * GitHub's lines above it: that is the cost of showing the original unchanged, and the
 * person accepted it.
 *
 * **`head` is for a surface that has no head of its own** — the line under Merge, the goal's
 * Confirm — and draws in the bad tone above the lines. A notice or a card passes none and
 * puts the head where its plate already has one.
 *
 * The press is a ghost `Button`, so it clears the 44px floor on a phone; nothing is
 * dropped below the breakpoint, and every line wraps rather than scrolls.
 */

import { type ReactNode, useState } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"
import type { GitHubWords } from "../format/github"
import AnsiText from "./AnsiText"
import Button from "./Button"

/** How many lines of the full text show before the fade, at the 16px line it is set in. */
const FADED_LINES = 2
const FADE = "linear-gradient(to bottom, black 65%, transparent)"

const GitHubRefusal = ({
  words,
  head,
}: {
  readonly words: GitHubWords
  readonly head?: string
}): ReactNode => {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {head !== undefined && <span className="text-sm font-medium text-tone-bad">{head}</span>}
      <div className="flex min-w-0 flex-col gap-0.5">
        {words.lines.map((line, i) => (
          <span key={`${String(i)}:${line}`} className="flex min-w-0 items-baseline gap-1.5">
            <span
              aria-hidden
              className={`font-mono text-xs ${i === 0 ? "text-tone-bad" : "invisible"}`}
            >
              ›
            </span>
            <span className="min-w-0 break-words font-mono text-xs leading-4 font-medium text-fg">
              {line}
            </span>
          </span>
        ))}
      </div>
      <p className="text-base leading-5 text-fg-muted">{words.fix}</p>
      <div className="flex min-w-0 flex-col items-start gap-0.5">
        <pre
          className="w-full min-w-0 overflow-hidden whitespace-pre-wrap break-words font-mono text-xs leading-4 text-fg-muted"
          style={
            open
              ? undefined
              : { maxHeight: `${String(FADED_LINES)}rem`, maskImage: FADE, WebkitMaskImage: FADE }
          }
        >
          <AnsiText text={words.full.trim()} />
        </pre>
        <Button
          variant="ghost"
          size="sm"
          icon={open ? ChevronDown : ChevronRight}
          aria-expanded={open}
          onClick={() => {
            setOpen(!open)
          }}
        >
          {open ? "Show less" : "Show all of it"}
        </Button>
      </div>
    </div>
  )
}

export default GitHubRefusal
