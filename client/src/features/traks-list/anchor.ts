/**
 * Where a confirmation floated over the list stands — `RowArchive`'s panel and
 * `ArchiveAll`'s — measured off the press as it stood when it was pressed. `RowArchive`
 * says why the panel is on `document.body` and why the measurement stays true.
 */

/** The gap between the press and the panel, in pixels — the drawer's `mb-1.5`. */
const GAP = 6

/** Where the panel stands, in the window's coordinates: its right edge on the press's,
 *  and its top below the press or its bottom above it. */
export type Anchor =
  | { readonly right: number; readonly top: number }
  | { readonly right: number; readonly bottom: number }

/** The side with more room wins, so the panel is not cut by the window's edge. */
export const anchorTo = (press: DOMRect): Anchor => {
  const right = window.innerWidth - press.right
  return window.innerHeight - press.bottom >= press.top
    ? { right, top: press.bottom + GAP }
    : { right, bottom: window.innerHeight - press.top + GAP }
}
