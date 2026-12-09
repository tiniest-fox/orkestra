/**
 * Something settled on the Compose thread, folded to the one line that says what it was
 * and how it ended, opening back to its card. A list item, under its row on the rail.
 */

import { useState, type ReactNode } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"

const Folded = ({
  line,
  children,
}: {
  readonly line: string
  /** The card the line opens to. */
  readonly children: ReactNode
}): ReactNode => {
  const [open, setOpen] = useState(false)
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <li className="flex min-w-0 flex-col gap-2 pl-8">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
        }}
        className="flex min-w-0 items-center gap-1.5 rounded-control px-1 py-0.5 text-left text-sm text-fg-muted hover:bg-hover-row max-sm:min-h-11"
      >
        <Chevron size={12} aria-hidden className="shrink-0 text-fg-subtle" />
        <span className="min-w-0 truncate">{line}</span>
      </button>
      {open && children}
    </li>
  )
}

export default Folded
