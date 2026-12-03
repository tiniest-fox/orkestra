/**
 * The second way out of a failed turn: send the rest of the plan back to the composer, on
 * a fresh session, rather than run the same turn again.
 *
 * **A press that is confirmed**, because it spends a composer turn and drops the failed
 * step's uncommitted edits. The plate carries only the press, beside Restart; what it costs
 * and the optional note for the composer wait in the confirmation — `ConfirmSheet` on a
 * phone, a panel anchored under the press at a desk, as `FinishedActs` floats its Archive.
 *
 * **The confirmation's press is `primary` where the plate's are `quiet`.** It sits on
 * `surface`, away from the error plate whose color a primary press would collide with.
 */

import type { KeyboardEvent, ReactNode } from "react"
import { Workflow } from "lucide-react"
import Button from "../../../components/Button"
import ConfirmSheet from "../../../components/ConfirmSheet"
import Confirmation from "../../../components/Confirmation"
import Field from "../../../components/Field"
import type { RecomposeWords } from "../../../format/failure"
import type { FailedRecomposing } from "./useRecomposeFailed"

const TrakRecompose = ({
  words,
  recomposing,
  phone,
}: {
  /** `recomposeWords` for whose turn failed. */
  readonly words: RecomposeWords
  readonly recomposing: FailedRecomposing
  readonly phone: boolean
}): ReactNode => {
  const note = (
    <Field
      id="recompose-note"
      label="A note for the composer"
      value={recomposing.note}
      onChange={recomposing.setNote}
      placeholder={words.placeholder}
      rows={3}
      disabled={recomposing.isPending}
      unzoomed
    />
  )
  const ask = {
    heading: words.heading,
    press: words.send,
    tone: "primary" as const,
    icon: Workflow,
    field: note,
    busy: recomposing.isPending,
    disabled: recomposing.disabled,
    said: recomposing.said,
    onCancel: recomposing.cancel,
    onConfirm: recomposing.send,
  }
  return (
    <span className="relative flex min-w-0 sm:inline-flex">
      <Button
        size="sm"
        variant="quiet"
        icon={Workflow}
        block={phone}
        disabled={recomposing.disabled}
        onClick={recomposing.open}
      >
        {words.press}
      </Button>
      {recomposing.asking && phone && <ConfirmSheet {...ask}>{words.says}</ConfirmSheet>}
      {recomposing.asking && !phone && (
        /* Escape is the wrapper's, as at `FinishedActs`' Archive: `Confirmation` takes
           focus onto its own press and owns no key handler. */
        <div
          role="dialog"
          aria-label={words.heading}
          className="absolute top-full left-0 z-10 mt-1 w-fit rounded-surface border border-border bg-surface shadow-modal"
          onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
            if (event.key === "Escape") recomposing.cancel()
          }}
        >
          <Confirmation {...ask}>{words.says}</Confirmation>
        </div>
      )}
    </span>
  )
}

export default TrakRecompose
