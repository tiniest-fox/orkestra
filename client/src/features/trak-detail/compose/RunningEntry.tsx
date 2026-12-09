/**
 * The step running beside a mid-step plan, as the plan card's first entry: the step, marked
 * `now`, with its live clock, and under its instruction what approving does to it. An
 * interrupt's message — the composer's words to the step — folds under that line, struck
 * through once it can no longer be sent.
 */

import { useState, type ReactNode } from "react"
import { ChevronRight } from "lucide-react"
import type { RunningFateDto } from "../../../api/types"
import Markdown from "../../../components/Markdown"
import { toneInk } from "../../../format/tone"
import type { MapRow } from "../family/rows"
import PlanStep from "../cards/plan/PlanStep"
import Elapsed from "../turns/activity/Elapsed"
import type { RunningWords } from "./midStep"

const RunningEntry = ({
  row,
  fate,
  words,
  clock,
}: {
  readonly row: MapRow
  readonly fate: RunningFateDto
  readonly words: RunningWords
  /** How long the step has run, while it runs. */
  readonly clock: string | undefined
}): ReactNode => {
  const [open, setOpen] = useState(false)
  const message = fate.fate === "interrupt" ? fate.message : undefined
  const ink = words.spent ? "text-fg-subtle" : toneInk[words.tone]
  const line = (
    <>
      <span className="min-w-0 text-left">{words.text}</span>
      {message === undefined ? undefined : (
        <ChevronRight
          size={12}
          aria-hidden
          className={`ml-auto shrink-0 ${open ? "rotate-90" : ""}`}
        />
      )}
    </>
  )
  return (
    <li
      aria-label={`${row.title} · running now`}
      className={`flex min-w-0 flex-col gap-1.5 rounded-surface border p-2.5 ${
        words.tone === "bad" && !words.spent ? "border-tone-bad/40" : "border-border"
      }`}
    >
      <PlanStep
        mark="now"
        glyph={row.mark}
        agent={row.title}
        instruction={row.caption}
        end={clock === undefined ? undefined : <Elapsed text={clock} />}
      />
      {message === undefined ? (
        <span className={`flex min-w-0 items-center gap-1.5 font-mono text-2xs ${ink}`}>
          {line}
        </span>
      ) : (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open)
          }}
          className={`-mx-1 flex min-w-0 items-center gap-1.5 rounded-control px-1 py-0.5 font-mono text-2xs hover:bg-hover-row max-sm:min-h-11 ${ink}`}
        >
          {line}
        </button>
      )}
      {message !== undefined && open ? (
        <blockquote
          className={`border-l-2 border-border pl-2 text-sm ${
            words.spent ? "text-fg-subtle line-through decoration-fg-subtle/40" : "text-fg"
          }`}
        >
          <Markdown>{message}</Markdown>
        </blockquote>
      ) : undefined}
    </li>
  )
}

export default RunningEntry
