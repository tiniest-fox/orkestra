/**
 * One section on the idle shelf (`IdleShelf`), as one line: a caret, the section's word
 * in grey, its group count, and the newest group's age at the right, in the idle rows'
 * age column. Pressed, it opens the section's idle rows under it, indented 16px, with the
 * `+N more` cut applied there as anywhere.
 *
 * **Grey rather than the section's tone**: nothing on the shelf is owed today, and a
 * colored word would ask for the look a live header does. The line is an idle row's own
 * box, so the touch floor holds below the breakpoint.
 *
 * Beside a wide drawer the line is the header's rail form, a count over the marks' column.
 *
 * **A press of the section's own sits beside the line's toggle, never in it** —
 * `trailing`, which only *Merged*'s *Archive all* fills, for the reason `SectionHeader`
 * gives: the line becomes a frame with the toggle and the press side by side, and the
 * toggle's hit area is stretched over the frame by a positioned `before:`. The age stays
 * at the right, outside the toggle but under its reach, so the shelf's ages still line up.
 * The rail form has no room, and draws none.
 */

import { useState, type ReactNode } from "react"
import { pileAge } from "./idle"
import IdleRows from "./IdleRows"
import type { Rungs } from "./pullRung"
import RailCount from "./RailCount"
import TrakIcon from "./TrakIcon"
import type { TrakRow } from "./tree"

const ShelfLine = ({
  title,
  rows,
  rungs,
  phone,
  rail,
  trailing,
}: {
  readonly title: string
  readonly rows: readonly TrakRow[]
  readonly rungs: Rungs
  readonly phone: boolean
  readonly rail: boolean
  /** A press beside the toggle, before the age. Not drawn in the rail form. */
  readonly trailing?: ReactNode
}): ReactNode => {
  const [open, setOpen] = useState(false)
  // oxlint-disable-next-line react/purity -- read once per render on purpose: the poll redraws it, and no compiler memoizes this render
  const age = pileAge(rows, Date.now())
  const head = (
    <>
      <span
        aria-hidden
        className={`text-fg-subtle transition-transform ${open ? "rotate-90" : ""}`}
      >
        <TrakIcon name="chevronRight" size={11} />
      </span>
      <span className="font-mono text-2xs uppercase tracking-wider text-fg-muted">{title}</span>
      <span className="font-mono text-2xs tabular-nums text-fg-subtle">{rows.length}</span>
    </>
  )
  // The age is pushed right by its own margin, or by the press before it when there is one
  // — two `ml-auto`s would split the free space and float the press mid-line.
  const tail = (pushed: boolean): ReactNode => (
    <>
      {age !== undefined && (
        <span className={`font-mono text-2xs text-fg-subtle ${pushed ? "" : "ml-auto"}`}>
          {age}
        </span>
      )}
      {/* The idle rows' chevron column, held empty so the two ages line up. */}
      <span aria-hidden className="ml-2 w-[13px] shrink-0" />
    </>
  )
  const rest = open && (
    <ul aria-label={title} className="flex flex-col pl-4">
      <IdleRows rows={rows} rungs={rungs} phone={phone} />
    </ul>
  )
  if (rail || trailing === undefined)
    return (
      <li>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          title={rail ? title : undefined}
          className="flex min-h-11 w-full items-center gap-2 px-gutter text-left transition-colors hover:bg-hover-row sm:min-h-7"
        >
          {rail ? (
            <RailCount title={title} tone="neutral" count={rows.length} />
          ) : (
            <>
              {head}
              {tail(false)}
            </>
          )}
        </button>
        {rest}
      </li>
    )
  return (
    <li>
      <div className="relative flex min-h-11 w-full items-center gap-2 px-gutter transition-colors hover:bg-hover-row sm:min-h-7">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex min-w-0 items-center gap-2 text-left before:absolute before:inset-0 before:content-['']"
        >
          {head}
        </button>
        <span className="relative z-10 ml-auto">{trailing}</span>
        {tail(true)}
      </div>
      {rest}
    </li>
  )
}

export default ShelfLine
