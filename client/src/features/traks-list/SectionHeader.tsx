/**
 * A section boundary: a hairline rule, a mono word in the page gutter, and a count.
 *
 * **Punctuation, not a container** — no pinned header, tinted ground or card: six of those
 * on one page is six more surfaces on a screen that already has rows to read. What is left
 * is the rule and the word, at `px-gutter` so the label's left edge lines up with the row
 * chip below it rather than the title.
 *
 * The lid is the one thing that is a container, and **every section has one** — so the
 * header is always a button and the caret is always drawn, six of them on one vertical
 * line. Which sections start shut is `SECTION_SHUT`'s to say, not this component's.
 * Shut, a header still shows its title and its count, so a lid is never a lie about an
 * empty box.
 *
 * **Beside a wide drawer the header is a count and nothing else** — the drawer leaves the
 * list its first 48px, where the title would be cut to a caret and half a glyph. The count
 * takes the tone and sits over the marks' column so each section's number heads the marks
 * under it. Only the contents change, never `SHELL`: the header keeps its height, so no
 * mark below it moves when the drawer opens or shuts. The title stays as the button's name
 * and its hover text.
 *
 * **A press of the section's own sits beside the lid, never in it** — `trailing`, which
 * only *Merged*'s *Archive all* fills. The header becomes a frame holding the toggle and
 * the press side by side, so no button is nested in another and a press on the control
 * never folds the section. The toggle's hit area is stretched over the whole frame by a
 * positioned `before:`, so the lid still opens from anywhere on the header; the press is
 * `relative z-10` to stay on top of that reach. The rail form has no room, and draws none.
 */

import type { ReactNode } from "react"
import { toneInk, type Tone } from "../../format/tone"
import type { IconName } from "./stateIcon"
import RailCount from "./RailCount"
import TrakIcon from "./TrakIcon"

/** Exported for `ForgeHold`, whose header is drawn at this shell's own measurements —
 *  the one header on the page that is not a lid. */
export const SHELL =
  "flex w-full items-baseline gap-2 border-t border-border px-gutter pt-10 pb-1.5 text-left"

/** `SHELL` centred rather than on the baseline, for a header holding a press: the press is
 *  44px tall on a phone, and a baseline row would hang the title at the top of it. Spelled
 *  out whole, since Tailwind finds classes only as literal text. */
const FRAME =
  "flex w-full items-center gap-2 border-t border-border px-gutter pt-10 pb-1.5 text-left"

const SectionHeader = ({
  title,
  tone,
  glyph,
  count,
  open,
  onToggle,
  rail,
  trailing,
}: {
  readonly title: string
  readonly tone: Tone
  /** A mark between the caret and the title, in the header's tone — `SECTION_GLYPH`. */
  readonly glyph: IconName | undefined
  readonly count: number
  readonly open: boolean
  readonly onToggle: () => void
  /** A wide drawer leaves the list its first 48px — the index rail's form. */
  readonly rail: boolean
  /** A press beside the toggle, at the header's far end. Not drawn in the rail form. */
  readonly trailing?: ReactNode
}): ReactNode => {
  const contents = rail ? (
    <RailCount title={title} tone={tone} count={count} />
  ) : (
    <>
      <span
        aria-hidden
        className={`self-center text-fg-subtle transition-transform ${open ? "rotate-90" : ""}`}
      >
        <TrakIcon name="chevronRight" size={11} />
      </span>
      {glyph !== undefined && (
        <span className={`self-center ${toneInk[tone]}`}>
          <TrakIcon name={glyph} size={11} />
        </span>
      )}
      <span className={`font-mono text-2xs uppercase tracking-wider ${toneInk[tone]}`}>
        {title}
      </span>
      <span className="font-mono text-2xs tabular-nums text-fg-subtle">{count}</span>
    </>
  )
  if (rail || trailing === undefined)
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        title={rail ? title : undefined}
        className={`${SHELL} transition-colors hover:bg-hover-row`}
      >
        {contents}
      </button>
    )
  return (
    <div className={`${FRAME} relative transition-colors hover:bg-hover-row`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-w-0 flex-1 items-baseline gap-2 text-left before:absolute before:inset-0 before:content-['']"
      >
        {contents}
      </button>
      <span className="relative z-10 -my-1">{trailing}</span>
    </div>
  )
}

export default SectionHeader
