/**
 * One person's level as Watch · Ask · Drive — three presses in one group, the picked one
 * outlined rather than filled, so a list of people reads as levels rather than as a column
 * of loud buttons. A member not yet in has none picked, and a press lets them in at it.
 *
 * **On a phone the group spans the row under the name and each press is 44px tall**, the
 * touch floor; on a desk it is a compact group beside the name.
 */

import type { ReactNode } from "react"
import type { ShareToDto } from "../api/types"

type Grant = Exclude<ShareToDto, "none">

const GRANTS: readonly { readonly to: Grant; readonly label: string }[] = [
  { to: "watch", label: "Watch" },
  { to: "ask", label: "Ask" },
  { to: "drive", label: "Drive" },
]

const LevelSegments = ({
  who,
  level,
  disabled,
  onPick,
}: {
  /** The person's name, for the group's accessible label. */
  readonly who: string
  /** The level they hold now, or `undefined` for a member not yet in. */
  readonly level: Grant | undefined
  readonly disabled: boolean
  readonly onPick: (to: Grant) => void
}): ReactNode => (
  <span
    role="radiogroup"
    aria-label={`${who}'s level`}
    className="flex shrink-0 rounded-control border border-border bg-surface-2 max-sm:w-full"
  >
    {GRANTS.map(({ to, label }) => {
      const picked = to === level
      return (
        <button
          key={to}
          type="button"
          role="radio"
          aria-checked={picked}
          disabled={disabled}
          onClick={() => {
            if (!picked) onPick(to)
          }}
          className={`-m-px flex-1 rounded-control border px-2.5 py-1 text-xs transition-colors max-sm:min-h-11 max-sm:text-sm disabled:cursor-not-allowed disabled:opacity-45 ${
            picked
              ? "z-10 border-fg bg-surface font-semibold text-fg"
              : "border-transparent text-fg-muted hover:bg-hover-bare"
          }`}
        >
          {label}
        </button>
      )
    })}
  </span>
)

export default LevelSegments
