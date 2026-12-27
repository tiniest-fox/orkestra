/**
 * A phone's way to send a finished trak back: the *Ask more* press on the band's first line,
 * and the bottom `Sheet` it opens, holding what the desk's box holds — `ChangeRequest`.
 * Inline, the box and an open pull request's row cost more of a 375×667 pane than the card
 * they were about, so on a phone the box is drawn only once somebody asks for it.
 *
 * **The press carries the count of what is ticked**, as an accent chip, and draws none at
 * zero. It is the one place the band says something is ticked, so the chip repeats nothing.
 *
 * **In the sheet, the ticked lines are named, each with its remove**, as at a desk, and the
 * Send is primary and full width: it is the sheet's one act, and Merge is behind the scrim.
 * The send's refusal draws under the field, so the sheet stays open on it.
 *
 * **The sheet is mounted in the band**, beside the confirmations `ArchiveActs` and
 * `MergeSplit` raise there — `FinishedFoot` says why nothing outranks it. A send that lands
 * takes the trak out of rest, which unmounts the band and the sheet with it.
 *
 * **A remove hands focus to the sheet's content before its own line goes.** The press it
 * was on unmounts, and focus on a removed node falls to `body` — outside the dialog, whose
 * Escape is a handler on its own node, so the sheet would stop shutting on it. The content
 * rather than the field, because focusing a field opens a phone's keyboard.
 */

import type { ReactNode } from "react"
import { useRef, useState } from "react"
import { MessageSquarePlus } from "lucide-react"
import Button from "../../../../components/Button"
import Field from "../../../../components/Field"
import Sheet from "../../../../components/Sheet"
import type { BoxWords } from "../finished"
import { pickedBase, reentryBody } from "../../pull-request/picks/reentryBody"
import type { Picked } from "../../pull-request/picks/reentryBody"
import PickedLines from "./PickedLines"
import type { Changes } from "./useReenter"

/** The field's id, which its label names — the desk's box uses the same, and only one of the
 *  two is ever in the tree. */
const FIELD = "reentry"

const AskMore = ({
  words,
  changes,
  picked,
  onRemove,
}: {
  /** `ChangeRequest`'s words. */
  readonly words: BoxWords
  readonly changes: Changes
  readonly picked: readonly Picked[]
  readonly onRemove: (key: string) => void
}): ReactNode => {
  const [open, setOpen] = useState(false)
  const content = useRef<HTMLDivElement>(null)
  const body = reentryBody(picked, changes.what)
  return (
    <>
      <Button
        variant="quiet"
        icon={MessageSquarePlus}
        block
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen(true)
        }}
      >
        {words.ask}
        {picked.length > 0 && (
          <span className="ml-0.5 rounded-pill bg-accent px-1.5 text-2xs leading-4 text-accent-ink">
            {String(picked.length)}
            <span className="sr-only"> ticked</span>
          </span>
        )}
      </Button>
      {open && (
        <Sheet
          label={words.label}
          tall={false}
          onClose={() => {
            setOpen(false)
          }}
        >
          <div ref={content} tabIndex={-1} className="flex flex-col gap-3 outline-none">
            <label className="text-base font-medium text-fg" htmlFor={FIELD}>
              {words.label}
            </label>
            {picked.length > 0 && (
              <div className="flex flex-col">
                <PickedLines
                  picked={picked}
                  disabled={changes.disabled}
                  onRemove={(key) => {
                    content.current?.focus()
                    onRemove(key)
                  }}
                />
              </div>
            )}
            <Field
              id={FIELD}
              label={words.label}
              value={changes.what}
              onChange={changes.write}
              disabled={changes.disabled}
              placeholder={words.placeholder}
            />
            {changes.said !== undefined && (
              <p role="alert" className="text-sm text-tone-bad">
                {changes.said}
              </p>
            )}
            <p className="text-sm text-fg-subtle">{words.foot}</p>
            <Button
              icon={MessageSquarePlus}
              block
              busy={changes.isPending}
              disabled={changes.disabled || body === ""}
              onClick={() => {
                changes.send(body, pickedBase(picked))
              }}
            >
              {words.send}
            </Button>
          </div>
        </Sheet>
      )}
    </>
  )
}

export default AskMore
