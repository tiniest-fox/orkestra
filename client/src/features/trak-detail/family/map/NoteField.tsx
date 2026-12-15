/**
 * The note for the composer on one plan entry, written where the entry is: in the desk
 * rail's card a press on its mark pins open, and under the phone's directive row. One
 * component, so the two cannot disagree about what a note says or which presses it offers.
 *
 * **Three faces.** No note yet: the field, Cancel and *Leave note*. A note pending: the
 * field holding it, Remove apart on the left and Save on the right. Just removed: *Note
 * removed* and Undo, with no confirmation first — undoing is cheaper than a question for
 * something this small, and the engine has already dropped it, so the badge goes at once.
 *
 * **One line says what the note will do**, because nothing else on screen does. On
 * `manual` it never fires by itself: it waits behind Recompose at the step's gate. On
 * every other mode it fires when the step is accepted with nobody reading it, and still
 * waits behind Recompose at any gate that stands for the person.
 */

import type { ReactNode } from "react"
import { useState } from "react"
import { StickyNote, Undo2 } from "lucide-react"
import Button from "../../../../components/Button"
import Field from "../../../../components/Field"
import type { Noting } from "../../useNote"

const NoteField = ({
  at,
  name,
  noting,
  phone,
  onDone,
}: {
  /** The plan entry the note is on. */
  readonly at: number
  /** What the entry is called on screen — `4 review` — for the line saying when it fires. */
  readonly name: string
  readonly noting: Noting
  /** The touch floor below the breakpoint: the larger presses. */
  readonly phone: boolean
  /** The person is done here — Cancel, or a note left or saved. */
  readonly onDone: () => void
}): ReactNode => {
  const pending = noting.noteAt(at)
  const [draft, setDraft] = useState(pending ?? "")
  const [removed, setRemoved] = useState<string | undefined>(undefined)
  const size = phone ? "md" : "sm"
  if (removed !== undefined && pending === undefined)
    return (
      <Removed
        noting={noting}
        size={size}
        onUndo={() => {
          noting.save(at, removed)
          setDraft(removed)
          setRemoved(undefined)
        }}
      />
    )
  const blank = draft.trim() === ""
  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-center gap-1.5 text-sm font-medium text-fg">
        <StickyNote
          size={12}
          strokeWidth={2.5}
          aria-hidden
          className="shrink-0 text-source-human"
        />
        Note for the composer
      </span>
      <Field
        id={`note-${String(at)}`}
        label="Note for the composer"
        placeholder="What should the plan change once this step is done?"
        rows={phone ? 4 : 3}
        value={draft}
        onChange={setDraft}
        unzoomed
        autoFocus
      />
      <span className="text-xs text-fg-subtle">
        {noting.manual
          ? `Waits behind Recompose at ${name}’s gate.`
          : `When ${name} is accepted, the composer replans with this. At a gate that stops for you, it waits behind Recompose.`}
      </span>
      <Said said={noting.said} />
      <span className={`flex items-center justify-between ${phone ? "gap-3" : "gap-2"}`}>
        {pending === undefined ? (
          <span />
        ) : (
          <Button
            variant="danger"
            size={size}
            disabled={noting.isPending}
            onClick={() => {
              noting.save(at, undefined)
              setRemoved(pending)
            }}
          >
            Remove
          </Button>
        )}
        <span className={`flex items-center ${phone ? "gap-3" : "gap-1"}`}>
          {pending === undefined && (
            <Button variant="ghost" size={size} onClick={onDone}>
              Cancel
            </Button>
          )}
          <Button
            variant="primary"
            size={size}
            busy={noting.isPending}
            disabled={blank || draft.trim() === pending}
            onClick={() => {
              noting.save(at, draft)
              onDone()
            }}
          >
            {pending === undefined ? "Leave note" : "Save"}
          </Button>
        </span>
      </span>
    </div>
  )
}

/** The face just after a removal: the engine has dropped the note, and Undo leaves it again. */
const Removed = ({
  noting,
  size,
  onUndo,
}: {
  readonly noting: Noting
  readonly size: "sm" | "md"
  readonly onUndo: () => void
}): ReactNode => (
  <div className="flex flex-col gap-2">
    <span className="flex items-center justify-between gap-2 rounded-control bg-surface-2 py-0.5 pl-3 pr-1">
      <span className="text-sm text-fg-muted">Note removed</span>
      <Button variant="ghost" size={size} icon={Undo2} disabled={noting.isPending} onClick={onUndo}>
        Undo
      </Button>
    </span>
    <Said said={noting.said} />
  </div>
)

/** The refusal the last press earned, where the presses are. */
const Said = ({ said }: { readonly said: string | undefined }): ReactNode =>
  said === undefined ? undefined : (
    <span role="alert" className="text-sm text-tone-bad">
      {said}
    </span>
  )

export default NoteField
