/**
 * Who is looking at the page's trak and what they may press, with the owner's share press
 * and whether the share list is open — one bundle, so the page reads the access answer once
 * and every builder below it asks the same `Viewer`.
 *
 * Whether the list is open is the page's rather than the header's: on a phone it is a sheet
 * the page draws after the pane — `ShareControl` says why.
 */

import { useState } from "react"
import type { SpeakersDto, TrakAccessDto } from "../../api/types"
import { useAccess } from "../../hooks/useAccess"
import { type Sharing, useShare } from "../../hooks/useShare"
import { type Viewer, viewerOf } from "./viewer"

export interface Viewing {
  readonly viewer: Viewer
  /** The access answer whole, for the faces and the share list. */
  readonly access: TrakAccessDto | undefined
  /** The owner's press on a person's level. */
  readonly acts: Sharing
  /** The share list is open. */
  readonly open: boolean
  readonly setOpen: (open: boolean) => void
}

export const useViewer = (id: string, speakers: SpeakersDto | undefined): Viewing => {
  const access = useAccess({ trak: id })
  const acts = useShare({ trak: id })
  const [open, setOpen] = useState(false)
  return { viewer: viewerOf(access, speakers), access, acts, open, setOpen }
}
