/**
 * What a page drawn before its engine answers says when the engine did not start: the host's
 * reason, and the engine's last lines behind an Output press. There is no Try again, since the
 * host tries by itself.
 *
 * It says nothing about where it lies: the caller places it, over the foot of the list or
 * above a trak's message box.
 */

import { useState, type ReactNode } from "react"
import { Unplug } from "lucide-react"
import { toneFill, toneInk } from "../format/tone"
import Button from "./Button"

const StartFailedPanel = ({
  name,
  reason,
  output,
}: {
  /** The project's name. */
  readonly name: string
  /** Why, in the host's words; `undefined` where it did not say. */
  readonly reason: string | undefined
  /** The last lines the engine printed; `undefined` draws no press. */
  readonly output: string | undefined
}): ReactNode => {
  const [open, setOpen] = useState(false)
  const printed = output !== undefined && output !== ""
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-surface border border-border bg-surface p-3 shadow-menu"
    >
      <div className="flex items-start gap-3">
        <span
          className={`flex size-8 shrink-0 items-center justify-center rounded-pill ${toneFill.bad} ${toneInk.bad}`}
        >
          <Unplug size={16} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-base font-medium break-words text-fg">{name} did not start</span>
          {reason !== undefined && (
            <span className="text-sm break-words text-fg-muted">{reason}</span>
          )}
          <span className="text-sm text-fg-muted">Orkestra keeps trying by itself.</span>
        </div>
        {printed && (
          <Button
            variant="quiet"
            size="sm"
            aria-expanded={open}
            onClick={() => {
              setOpen(!open)
            }}
          >
            Output
          </Button>
        )}
      </div>
      {printed && open && (
        <pre className="max-h-40 w-full overflow-auto rounded-control bg-surface-2 p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-fg">
          {output}
        </pre>
      )}
    </div>
  )
}

export default StartFailedPanel
