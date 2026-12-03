/**
 * The phone's share list: `SharePanel` in the bottom sheet, drawn by the page after the
 * pane — `ShareControl` says why not by the header. Opened from the faces or from Share…
 * in the `⋯`.
 */

import type { ReactNode } from "react"
import type { TrakAccessDto } from "../api/types"
import { sharesHere } from "./ShareControl"
import type { ShareActs } from "./SharePanel"
import SharePanel from "./SharePanel"
import Sheet from "./Sheet"

const ShareSheet = ({
  access,
  kind,
  acts,
  onClose,
}: {
  readonly access: TrakAccessDto
  readonly kind: "trak" | "goal"
  readonly acts: ShareActs
  readonly onClose: () => void
}): ReactNode => {
  const owns = sharesHere(access)
  return (
    <Sheet
      label={owns ? `Share this ${kind}` : `Who is in this ${kind}`}
      tall={false}
      onClose={onClose}
    >
      <SharePanel access={access} kind={kind} acts={owns ? acts : undefined} onClose={onClose} />
    </Sheet>
  )
}

export default ShareSheet
