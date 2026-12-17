/**
 * The viewer's role in somebody else's trak, as a chip beside the faces, and the card it
 * opens saying what the role lets them do and who can change it. The card changes nothing:
 * only the owner moves a person's level, from their own Share list.
 */

import type { KeyboardEvent, ReactNode } from "react"
import { useState } from "react"
import { roleOf, type SharedLevel } from "../format/sharing"

const RoleChip = ({
  level,
  owner,
}: {
  readonly level: SharedLevel
  /** The owner's login, whom the card names as the one who changes the role. */
  readonly owner: string | undefined
}): ReactNode => {
  const [open, setOpen] = useState(false)
  const { noun, icon: Icon, allows } = roleOf(level)
  return (
    <span
      className="relative block shrink-0"
      onKeyDown={(event: KeyboardEvent<HTMLSpanElement>) => {
        if (event.key === "Escape") setOpen(false)
      }}
    >
      <button
        type="button"
        aria-label={`Your role: ${noun}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(!open)
        }}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-pill border border-border px-2 py-0.5 text-sm text-fg-muted hover:bg-hover-bare max-sm:min-h-11 max-sm:px-2.5"
      >
        <Icon size={13} aria-hidden className="shrink-0 text-fg-subtle" />
        {noun}
      </button>
      {open && (
        <span
          role="dialog"
          aria-label="Your role"
          className="absolute right-0 z-10 mt-1 flex w-64 flex-col gap-1 rounded-surface border border-border bg-surface p-3 shadow-lg"
        >
          <span className="flex items-center gap-1.5">
            <Icon size={14} aria-hidden className="shrink-0 text-fg-subtle" />
            <span className="text-base font-medium text-fg">{noun}</span>
          </span>
          <span className="text-sm text-fg-muted">{allows}</span>
          {owner === undefined ? undefined : (
            <span className="text-sm text-fg-subtle">Only @{owner} can change your role.</span>
          )}
        </span>
      )}
    </span>
  )
}

export default RoleChip
