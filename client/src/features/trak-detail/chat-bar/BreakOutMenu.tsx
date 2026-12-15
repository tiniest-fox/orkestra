/**
 * The filing cluster on a phone: *File it* and *Recompose* behind one `⋯` at the bar's
 * right edge, rather than two presses beside the box.
 *
 * **Two plates cost the field about 96px at a phone's 375**, which is a third of what the
 * box had left; one press costs it half that. The desk keeps the pair, where the field has
 * room for both — `BreakOut` draws one or the other on `usePhone`'s answer.
 *
 * **The touch target runs to the screen's edge.** The trigger is a 44px square plus the
 * bar's own 16px of `px-4`, pulled into that padding by `-mr-4`, so a thumb pressing at the
 * edge lands on it. Nothing draws in the extra 16px: the trigger is ghost-like, with no
 * plate whose edge would show the box is wider than its glyph. The menu's `relative`
 * wrapper keeps the 44px width, so the panel's `right-0` sits on the bar's padding line
 * rather than flush with the glass.
 *
 * **Not in a `Reveal`.** Its inner span is `overflow-hidden`, which would clip both the
 * 16px pulled into the padding and the panel hanging above the trigger. So the press
 * arrives and leaves without the fade the desk pair keeps.
 *
 * **The trigger shows the filing's spinner.** Choosing *File it* shuts the panel, so the
 * item cannot carry `busy`; the trigger swaps to the spinner instead, one module-level
 * trigger per state so `OverflowMenu` keeps its identity across renders.
 *
 * **A note waiting behind Recompose wears the disc twice**: on the trigger, the only thing
 * on screen saying it waits while the menu is shut, and after the Recompose item's label,
 * which carries the note's first two lines. The menu stays where it is; Recompose does not
 * leave it for the note.
 */

import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { Loader2, MoreHorizontal, PackageCheck, Route } from "lucide-react"
import MenuItem from "../../../components/MenuItem"
import OverflowMenu, { type TriggerProps } from "../../../components/OverflowMenu"
import type { Filing } from "../useFile"
import type { Recomposing } from "./useRecompose"
import type { GateNote } from "../useNote"
import NoteDisc from "../cards/gate/NoteDisc"

const trigger = (busy: boolean, noted: boolean) => {
  const Glyph = busy ? Loader2 : MoreHorizontal
  const glyph = <Glyph size={18} aria-hidden className={busy ? "animate-spin" : undefined} />
  const Trigger = ({ open, toggle }: TriggerProps): ReactNode => (
    <button
      type="button"
      aria-label={noted ? "More actions — your note waits" : "More actions"}
      aria-expanded={open}
      aria-haspopup="menu"
      onClick={toggle}
      className="-mr-4 inline-flex h-11 w-15 shrink-0 items-center justify-center pr-4 text-fg-muted transition-colors hover:text-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
    >
      {noted ? <NoteDisc>{glyph}</NoteDisc> : glyph}
    </button>
  )
  return Trigger
}

const IDLE = trigger(false, false)
const BUSY = trigger(true, false)
const NOTED_IDLE = trigger(false, true)
const NOTED_BUSY = trigger(true, true)

/**
 * Recompose's item while a note waits behind it: the disc after the label, and the note
 * under it, two lines at most — the one place on a phone the note's words are, met exactly
 * where Recompose is chosen. The whole note is in the sheet the item opens.
 */
const NotedItem = ({ note }: { readonly note: GateNote }): ReactNode => (
  <span className="flex min-w-0 flex-col gap-0.5">
    <span className="flex items-center gap-2">
      <Route size={13} aria-hidden />
      Recompose
      <NoteDisc />
    </span>
    <span className="line-clamp-2 pl-5 text-xs text-fg-muted">“{note.text}”</span>
  </span>
)

/** A glyph and its words, at the size `Button` draws a glyph beside a label. */
const Item = ({
  icon: Icon,
  children,
}: {
  readonly icon: LucideIcon
  readonly children: string
}): ReactNode => (
  <span className="flex items-center gap-2">
    <Icon size={13} aria-hidden />
    {children}
  </span>
)

/** The trigger: spinning while a filing is in flight, wearing the disc while a note waits. */
const triggerFor = (busy: boolean, note: GateNote | undefined) =>
  note === undefined ? (busy ? BUSY : IDLE) : busy ? NOTED_BUSY : NOTED_IDLE

const BreakOutMenu = ({
  filing,
  recomposing,
}: {
  /** The filing press, where the state offers it. `undefined` leaves its item out. */
  readonly filing: Filing | undefined
  /** The recompose press, where the state offers it here. `undefined` leaves its item out. */
  readonly recomposing: Recomposing | undefined
}): ReactNode =>
  filing === undefined && recomposing === undefined ? undefined : (
    <span className="ml-1 flex">
      <OverflowMenu up trigger={triggerFor(filing?.isPending === true, recomposing?.note)}>
        {(shut) => (
          <>
            {filing !== undefined && (
              <MenuItem
                disabled={filing.disabled || filing.isPending}
                onClick={() => {
                  shut()
                  filing.file()
                }}
              >
                <Item icon={PackageCheck}>File it</Item>
              </MenuItem>
            )}
            {recomposing !== undefined && (
              <MenuItem
                // Live while something else drives, as the desk's press is: it opens a
                // field, and the send inside the sheet is what the custody guard is on.
                disabled={recomposing.asking}
                onClick={() => {
                  shut()
                  recomposing.open()
                }}
              >
                {recomposing.note === undefined ? (
                  <Item icon={Route}>Recompose</Item>
                ) : (
                  <NotedItem note={recomposing.note} />
                )}
              </MenuItem>
            )}
          </>
        )}
      </OverflowMenu>
    </span>
  )

export default BreakOutMenu
