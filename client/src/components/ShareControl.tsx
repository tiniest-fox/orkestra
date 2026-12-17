/**
 * The faces of the people in a trak or goal, and the owner's Share press beside them, where
 * the header places them. A press on the faces opens who is in; Share opens the same list
 * with its controls. On a desk it opens as a popover under the presses; on a phone there
 * is no Share press here — it is the first item of the `⋯` — and the page draws the
 * sheet after the pane, since a sheet mounted inside the header ranks at the header's rung
 * (`client-style`). So whether it is open is the page's, and this only asks.
 *
 * **The popover hangs from the header's right edge below `@6xl`, never from the presses.**
 * There the presses sit left of the `⋯` and Close, as far in as 90px, and a 448px list
 * right-aligned to them runs past the left edge of the 440px column beside the side panel.
 * So the group is not positioned below `@6xl`, the popover's containing block is the
 * header — `ScreenHeader`'s `relative` — and it takes the header's padding as its right
 * edge and the header's width less that padding as its widest. From `@6xl` the header is
 * one row and wide enough, so the group is positioned and the popover keeps to the presses.
 * Its `top` is left unset either way, so it opens straight under the presses' row: the
 * static position.
 *
 * **A viewer in somebody else's trak is told their role** — `role`. On a desk it is a chip
 * beside the faces, opening a card; on a phone the chip would cut the title, so the faces
 * press carries it instead: a dot with the role's icon in the viewer's own face's place.
 *
 * **Draws nothing on an engine that serves one person** — `sharingDrawn`.
 */

import type { KeyboardEvent, ReactNode } from "react"
import { UserPlus } from "lucide-react"
import type { TrakAccessDto } from "../api/types"
import { ownerOf, roleOf, sharingDrawn, type SharedLevel } from "../format/sharing"
import Button from "./Button"
import FaceStack from "./FaceStack"
import RoleChip from "./RoleChip"
import RoleFaces from "./RoleFaces"
import type { ShareActs } from "./SharePanel"
import SharePanel from "./SharePanel"

/** Whether the viewer may change who is in: the owner, on the root. */
export const sharesHere = (access: TrakAccessDto | undefined): boolean =>
  access !== undefined && access.level === "owner" && access.root === undefined

const ShareControl = ({
  access,
  kind,
  phone,
  open,
  onOpen,
  onClose,
  acts,
  role,
}: {
  readonly access: TrakAccessDto | undefined
  readonly kind: "trak" | "goal"
  readonly phone: boolean
  /** The list is open — on a desk drawn here, on a phone by the page. */
  readonly open: boolean
  readonly onOpen: () => void
  readonly onClose: () => void
  readonly acts: ShareActs
  /** The viewer's level where somebody else owns the item: the chip, or the phone's dot. */
  readonly role?: SharedLevel | undefined
}): ReactNode => {
  if (access === undefined || !sharingDrawn(access)) return null
  const owns = sharesHere(access)
  const dotted = phone && role !== undefined
  return (
    <span
      className="block @6xl:relative"
      onKeyDown={(event: KeyboardEvent<HTMLSpanElement>) => {
        if (event.key === "Escape") onClose()
      }}
    >
      <span className="flex items-center gap-2">
        {dotted ? (
          <button
            type="button"
            aria-label={`Who is in — your role: ${roleOf(role).noun}`}
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={open ? onClose : onOpen}
            className="flex min-h-11 items-center gap-1 rounded-control px-1"
          >
            <RoleFaces
              level={role}
              others={access.people.filter((p) => p.user !== access.user).map((p) => p.login)}
            />
          </button>
        ) : (
          <button
            type="button"
            aria-label="Who is in"
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={open ? onClose : onOpen}
            className="flex items-center rounded-control px-1 py-1 hover:bg-hover-bare max-sm:min-h-11"
          >
            <FaceStack logins={access.people.map((p) => p.login)} max={phone ? 3 : 4} />
          </button>
        )}
        {role !== undefined && !phone && <RoleChip level={role} owner={ownerOf(access)?.login} />}
        {owns && !phone && (
          <Button variant="quiet" size="md" icon={UserPlus} onClick={open ? onClose : onOpen}>
            Share
          </Button>
        )}
      </span>
      {open && !phone && (
        <span
          role="dialog"
          aria-label={owns ? `Share this ${kind}` : `Who is in this ${kind}`}
          className="absolute right-4 z-10 mt-1 block max-h-[70vh] w-md max-w-[calc(100cqw-2rem)] overflow-y-auto rounded-surface border border-border bg-surface p-4 shadow-menu @6xl:right-0"
        >
          <SharePanel
            access={access}
            kind={kind}
            acts={owns ? acts : undefined}
            onClose={onClose}
          />
        </span>
      )}
    </span>
  )
}

export default ShareControl
