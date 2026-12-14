/**
 * The strip down the left of the drawer's pane: a fixed width, an edge, and whatever the
 * caller draws in it.
 *
 * **Two drawers have to agree about it**, and only one of them knows what a trak is. `TrakRail` fills it; `LoadingDrawer` draws
 * it empty, for exactly the reason it already draws `StepBar` `disabled` — so nothing
 * moves between the frame before a trak exists and the frame after. A second copy of this width would be a second answer about where the pane starts,
 * and the jump would appear at the one moment a person is watching.
 *
 * What goes in it is the caller's: `TrakRail` reads a `Band[]`, a type this cannot see from
 * here. Same split as `Plate` and `StepMark` — the box and the edge are the system's, the
 * marks are the feature's.
 *
 * **It is its own scroll container, and it fades at the foot.** A plan long enough to
 * overflow is ordinary — a re-composed plan easily outgrows the drawer — and the mark that
 * falls off the bottom is the *ending*, the one a reader most wants. The fade is a
 * `mask-image` on the container rather than a gradient inside it, because a gradient that
 * is a child of a scroll box scrolls away with the content, which is the one thing a scroll
 * cue must not do.
 *
 * **It declares no `overscroll-behavior`, and do not add one back.** It carried
 * `overscroll-contain`, explained as what stopped a gesture running off the end of this
 * strip from reaching the list behind the drawer — which `components/Drawer` does, from
 * every position inside it, so the class was by then restating an ancestor — it was the
 * only thing refusing the chain from here until the drawer's column took the boundary, and
 * nothing since. Measured at this strip's end with 600 more wheeled in: the page holds at 0
 * either way. A second copy of a boundary can disagree with the first, and this one already
 * had, in that comment.
 *
 * `w-12` is 48px by measurement rather than taste: a 24px plate, a 3px position marker and
 * a gutter stop fitting together below about 40, and the spawn cell measures 36 wide.
 *
 * **It is in flow on every surface**, a plain 48px column with the pane taking the rest of
 * the row. Nothing beside it may `transform`: `Lightbox` and `ChangeSheet` are `fixed`
 * inside the pane. **It masks everything it holds**, `fixed` descendants
 * included — `mask-image` clips its whole subtree — so a card that hangs off a mark goes
 * beside it, as `TrakRail`'s does, never in it.
 */

import type { ReactNode } from "react"

const Rail = ({ children }: { readonly children?: ReactNode }): ReactNode => (
  <div
    className="flex w-12 shrink-0 flex-col items-center overflow-y-auto border-r border-border bg-surface py-2"
    style={{ maskImage: "linear-gradient(to bottom, #000 calc(100% - 28px), transparent)" }}
  >
    {children}
  </div>
)

export default Rail
