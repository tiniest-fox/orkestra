/**
 * *Archive all* on the *Merged* header: one press for the pile whose rows each owe the
 * person the same one — `RowArchive`'s confirmation, said of all of them, against
 * `useArchiveAll`. It spends nothing.
 *
 * **Beside the lid, never in it.** `SectionHeader` draws this next to its toggle rather
 * than inside the button, so a press here neither nests a button in a button nor folds
 * the section.
 *
 * **The panel is `RowArchive`'s**: on `document.body`, on a layer over the window,
 * anchored to the press — and on a phone `ConfirmSheet` instead, under the thumb. It
 * outlives the run only when something was refused, to say which and why; a run that
 * landed everything shuts it, and the section leaves the list as the list refetches.
 *
 * **While it runs the press says how far it has got**, and stays disabled — shutting the
 * panel does not stop the run. **A run that ends with a refusal opens the panel again**
 * if it was shut, so the report is read rather than missed; and pressing again never
 * clears it — only the next run does.
 */

import type { KeyboardEvent, MouseEvent, ReactNode } from "react"
import { useRef, useState } from "react"
import { createPortal } from "react-dom"
import Confirmation from "../../components/Confirmation"
import ConfirmSheet from "../../components/ConfirmSheet"
import { anchorTo, type Anchor } from "./anchor"
import { archiveAllMembers, archiveAllScope } from "./archiveMembers"
import type { TrakRow } from "./tree"
import { earlyLook } from "../../format/early"
import { useEarly } from "../../hooks/useEarlyPage"
import { useArchiveAll } from "./useArchiveAll"

/** Open on a phone has no anchor: the sheet rises from the foot. */
type Open = Anchor | "sheet"

const ArchiveAll = ({
  rows,
  phone,
}: {
  /** Every group the *Merged* section holds, idle ones included. */
  readonly rows: readonly TrakRow[]
  readonly phone: boolean
}): ReactNode => {
  const archiving = useArchiveAll()
  const early = useEarly("list")
  const [open, setOpen] = useState<Open | undefined>(undefined)
  const press = useRef<HTMLSpanElement>(null)
  const run = archiveAllMembers(rows)
  const count = run.go.length
  const shut = (): void => {
    setOpen(undefined)
  }
  const opened = (): Open | undefined => {
    if (phone) return "sheet"
    const box = press.current?.getBoundingClientRect()
    return box === undefined ? undefined : anchorTo(box)
  }

  const heading = count === 1 ? "Archive 1 trak?" : `Archive ${String(count)} traks?`
  const report = (
    <>
      {archiving.isPending && (
        <span role="status" className="text-sm text-fg-muted">
          Archived {archiving.done} of {archiving.total}…
        </span>
      )}
      {archiving.refused !== undefined && archiving.refused.length > 0 && (
        <ul role="alert" aria-label="Not archived" className="flex flex-col gap-1 text-sm">
          {archiving.refused.map((refused) => (
            <li key={refused.id}>
              <span className="text-fg">{refused.name}</span>{" "}
              <span className="text-tone-bad">{refused.said}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
  const confirmation = {
    heading,
    press: "Archive all",
    busy: archiving.isPending,
    disabled: archiving.disabled || count === 0,
    onCancel: shut,
    onConfirm: () => {
      archiving.archive(run, (refused) => {
        // Measured now rather than at the first press: the list may have moved under it.
        setOpen(refused.length === 0 ? undefined : (shown) => shown ?? opened())
      })
    },
    field: report,
    children: archiveAllScope(count, run.running.length),
  }

  return (
    <span ref={press} className="flex">
      {/* In the header's own type rather than a `Button`: the header is punctuation, and a
          filled press there would be the loudest thing on the page. 24px like a row's
          press on a desk, and the 44px touch floor below the breakpoint. */}
      <button
        type="button"
        disabled={archiving.isPending || early === "waiting"}
        aria-label={archiving.isPending ? undefined : "Archive all merged traks"}
        className={`flex h-6 items-center rounded-control px-2 font-mono text-2xs uppercase tracking-wider text-fg-muted transition-colors hover:bg-hover-bare hover:text-fg disabled:cursor-not-allowed max-sm:h-11 max-sm:px-3 ${early === "waiting" ? "" : "disabled:opacity-60"} ${earlyLook(early)}`}
        onClick={() => {
          if (early !== "waiting") setOpen(opened())
        }}
      >
        {archiving.isPending
          ? `Archiving ${String(archiving.done)} of ${String(archiving.total)}…`
          : "Archive all"}
      </button>
      {open === "sheet" && createPortal(<ConfirmSheet {...confirmation} />, document.body)}
      {open !== undefined &&
        open !== "sheet" &&
        createPortal(
          <div
            className="fixed inset-0 z-40"
            onClick={(event: MouseEvent<HTMLDivElement>) => {
              if (event.target === event.currentTarget) shut()
            }}
            onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
              event.stopPropagation()
              if (event.key === "Escape") shut()
            }}
          >
            <div
              role="dialog"
              aria-label={heading}
              className="absolute w-fit rounded-surface border border-border bg-surface shadow-modal"
              style={open}
            >
              <Confirmation {...confirmation} />
            </div>
          </div>,
          document.body,
        )}
    </span>
  )
}

export default ArchiveAll
