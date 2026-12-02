/**
 * A door to a new trak that a host has turned off: drawn muted where it stood, and still
 * pressable. Pressing it — or, on a desk, hovering on it — opens a popover anchored to it
 * with the host's sentence and action (`StartBlockNote`); pressing it again, Escape, or a
 * press anywhere else shuts it.
 *
 * **Muted rather than `disabled`**, because a disabled button swallows the press that
 * explains it. The caller draws the door itself from `press`, so each door keeps its own
 * shape — the app bar's buttons, a half of the dock's pill, an empty state's button and
 * the git notice's fix — and wraps it in `MUTED`.
 *
 * **Hover opens only for a mouse.** A tap raises a synthetic enter with no leave, so a
 * popover a tap opened by hover would stay open after the second tap shut it.
 *
 * In the tree of the door that opened it, on its host's rung, for the reason
 * `components/README.md`'s layering gives.
 */

import type { KeyboardEvent, PointerEvent, ReactNode } from "react"
import { useCallback, useRef, useState } from "react"
import type { StartBlock } from "../slots"
import { useTapOutside } from "../hooks/useTapOutside"
import StartBlockNote from "./StartBlockNote"

/** `Button`'s disabled look without the `disabled` that would swallow the press. */
export const MUTED = "opacity-45"

/** What the door is handed to press with. */
export interface DoorPress {
  readonly "aria-disabled": true
  readonly "aria-expanded": boolean
  readonly "aria-haspopup": "dialog"
  readonly onClick: () => void
}

/** Where the popover opens from its door, and where along its edge the tail points. */
export type Anchor = "below-end" | "below-center" | "above-center" | "above-start"

/* Whole class names per anchor, never assembled — Tailwind finds classes by scanning. */
const PANEL: Record<Anchor, string> = {
  "below-end": "top-full right-0 pt-2.5",
  "below-center": "top-full left-1/2 -translate-x-1/2 pt-2.5",
  "above-center": "bottom-full left-1/2 -translate-x-1/2 pb-2.5",
  "above-start": "bottom-full left-0 pb-2.5",
}

/* The tail: a square turned 45°, edged on the two sides facing out. */
const TAIL: Record<Anchor, string> = {
  "below-end": "-top-1.5 right-8 border-t border-l",
  "below-center": "-top-1.5 left-1/2 -ml-1.5 border-t border-l",
  "above-center": "-bottom-1.5 left-1/2 -ml-1.5 border-r border-b",
  "above-start": "-bottom-1.5 left-6 border-r border-b",
}

const BlockedDoor = ({
  block,
  at,
  grow = false,
  children,
}: {
  readonly block: StartBlock
  readonly at: Anchor
  /** The door fills its slot, as a half of the dock's pill does. */
  readonly grow?: boolean
  readonly children: (press: DoorPress) => ReactNode
}): ReactNode => {
  const [open, setOpen] = useState(false)
  const [hover, setHover] = useState(false)
  const root = useRef<HTMLSpanElement>(null)
  const shut = useCallback(() => {
    setOpen(false)
  }, [])
  useTapOutside(root, open, shut)
  const mouse = (on: boolean) => (event: PointerEvent<HTMLSpanElement>) => {
    if (event.pointerType === "mouse") setHover(on)
  }
  const shown = open || hover
  return (
    <span
      ref={root}
      className={`relative ${grow ? "flex flex-1" : "inline-flex"}`}
      onPointerEnter={mouse(true)}
      onPointerLeave={mouse(false)}
      onKeyDown={(event: KeyboardEvent<HTMLSpanElement>) => {
        if (event.key === "Escape") {
          setOpen(false)
          setHover(false)
        }
      }}
    >
      {children({
        "aria-disabled": true,
        "aria-expanded": shown,
        "aria-haspopup": "dialog",
        onClick: () => {
          setOpen(!open)
          setHover(false)
        },
      })}
      {shown && (
        <span className={`absolute z-10 w-80 max-w-[calc(100vw-2rem)] ${PANEL[at]}`}>
          <span
            role="dialog"
            aria-label={block.action.label}
            className="relative flex rounded-surface border border-border bg-surface p-3 shadow-modal"
          >
            <span
              aria-hidden
              className={`absolute size-3 rotate-45 border-border bg-surface ${TAIL[at]}`}
            />
            <StartBlockNote block={block} />
          </span>
        </span>
      )}
    </span>
  )
}

export default BlockedDoor
