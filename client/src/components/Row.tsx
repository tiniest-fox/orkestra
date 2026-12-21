import type { ReactNode } from "react"

/**
 * The shell of a list row: a leading mark, a stack of lines, a trailing slot — and, for
 * a row that has something running underneath it, a full-width slot beneath.
 *
 * It owns the row's *shape and state* — padding, rhythm, and the hover tint — and
 * nothing about what is in it. What goes in the four slots is the feature's business; a
 * row that knew what a trak was could not be used by a second list.
 *
 * **Hover is `hover-row`, not `surface-2`.** They look similar and mean opposite things:
 * `surface-2` is the *recessed* mechanism, and a row under the cursor has not changed
 * level — it is the same surface, momentarily marked. `hover-row` is an alpha, so it
 * composites over whatever the row is sitting on rather than replacing it.
 *
 * Renders an `<li>`, so it belongs inside a `<ul>`/`<ol>`. That is the markup a list
 * wants, and the tests assert on roles rather than on classes.
 *
 * **`group` is part of the contract.** A trailing affordance that appears on hover uses
 * `group-hover:` against the row, which is why the class is here and not optional.
 *
 * **`relative` and `group` are on the row, never on the `<li>`.** A caller's full-row
 * click overlay is an `::after` at `inset-0`, which resolves against the nearest
 * positioned ancestor — so on the `<li>` it would spread over `below` as well and eat
 * every click in it, and the hover tint would light the row up whenever the cursor was
 * anywhere beneath it.
 */

/** A row whose item is not open: the hover tint, as the row's own background. */
export const ROW_SHUT = "hover:bg-hover-row"

/**
 * **An open row is the one whose item is open beside the list** — a trak in the drawer. It
 * draws a half-strength `surface-2` ground and a 3px accent bar flush to its left edge,
 * laid over the padding so nothing in the row moves. The hover tint still has to show on
 * it, and one background class would replace the other, so on an open row the ground is
 * the row's background and the tint moves to a `::before` behind the content — `isolate`
 * is what keeps that layer above the ground rather than under it.
 *
 * These two strings are the one source of the open-row marking for any list, `Row` or
 * not. Both layers are `absolute`, so the element carrying them must be positioned: a
 * caller outside `Row` adds `relative` itself, as `Row` does on its own class list.
 */
export const ROW_OPEN =
  "isolate bg-surface-2/50 before:absolute before:inset-0 before:-z-10 before:transition-colors hover:before:bg-hover-row after:absolute after:inset-y-0 after:left-0 after:w-0.75 after:bg-accent"

export default function Row({
  leading,
  trailing,
  below,
  open = false,
  children,
}: {
  /** A status mark, an icon, a dot. Kept out of the text stack so the lines align. */
  leading?: ReactNode
  /** Actions, or whatever the row says about itself on the right. Sits above any
   *  full-row click overlay on `z-10`, so it takes its own clicks. */
  trailing?: ReactNode
  /** Full width, under the row and inside the same `<li>` — a band of work the row is
   *  waiting on. Outside the row's own hover and click target. */
  below?: ReactNode
  /** The row's item is open beside the list. */
  open?: boolean
  children: ReactNode
}) {
  return (
    <li>
      <div
        data-open={open ? "" : undefined}
        className={`group relative flex items-start gap-4 px-gutter py-2.5 transition-colors ${open ? ROW_OPEN : ROW_SHUT}`}
      >
        {leading}
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
        {trailing === undefined ? null : (
          <div className="relative z-10 flex min-h-6 shrink-0 items-center gap-2 pl-3">
            {trailing}
          </div>
        )}
      </div>
      {below}
    </li>
  )
}
