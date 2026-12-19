/**
 * One person, as a disc: their initials over a wash of a hue derived from their handle.
 * A host may give a picture for the handle through the `personPicture` slot, drawn inside
 * the disc; the initials remain the fallback when there is none or it fails to load.
 *
 * **The colour is inline and cannot be a token, which is the exception rather than a
 * relaxation.** A token names a fixed decision and there is no fixed set of people — the
 * hue comes out of `avatarHue`, so `styles.css` has nothing to name. What the expression
 * does honour is the two rules that matter: it is mixed against `--color-surface` and
 * `--color-fg`, so it follows the scheme instead of assuming a light one, and the wash is
 * weak enough that a disc never competes with a tone plate. *Who did this* is its own
 * family and must not borrow from *how it is going* — `styles.css` carries that rule as
 * `source-human`/`source-machine`.
 *
 * **Never `aria-hidden`.** The handle is the label, because on a comment row the disc and
 * the name say the same thing and on the stack beside the Review verdict the disc is the
 * only thing that says it at all.
 *
 * **The disc is its own box, and a ring goes on it rather than on a wrapper.** It is
 * `display: flex`, not `inline-flex`: an inline-level disc inside a block box sits in a line
 * box whose height is the inherited strut, so the box around it is taller than the disc and
 * a ring drawn on that box is an oval apart from the face. A face that needs to stand off
 * its neighbors asks for `ring`, which is a box shadow and leaves the disc's size alone.
 */

import { useState, type ReactNode } from "react"
import { avatarHue, initials } from "../format/people"
import { personPicture } from "../slots"

/**
 * Four sizes: a face on a list row's square, a face in a stack or on a bubble, the review
 * stack, and a person in a list.
 */
const BOX: Record<"xs" | "sm" | "md" | "lg", string> = {
  xs: "size-3.5 text-2xs",
  sm: "size-4 text-2xs",
  md: "size-5 text-2xs",
  lg: "size-7 text-xs",
}

const Avatar = ({
  who,
  size = "md",
  monogram = false,
  ring = false,
}: {
  readonly who: string
  readonly size?: "xs" | "sm" | "md" | "lg"
  /** One letter rather than two — for a face that overlaps its neighbor, which hides a second. */
  readonly monogram?: boolean
  /** A surface-colored ring hugging the disc — for a face that overlaps a neighbor or a mark. */
  readonly ring?: boolean
}): ReactNode => {
  const hue = String(avatarHue(who))
  const src = personPicture?.(who)
  // The address that failed rather than a flag, so a disc handed another person tries
  // their picture without an effect to reset it.
  const [failed, setFailed] = useState<string | undefined>(undefined)
  const picture = src !== undefined && src !== failed
  const letters = monogram ? initials(who).slice(0, 1) : initials(who)
  return (
    <span
      role="img"
      aria-label={who}
      title={who}
      className={`flex shrink-0 items-center justify-center rounded-pill font-medium ${BOX[size]}${ring ? " ring-2 ring-surface" : ""}`}
      style={{
        background: `color-mix(in oklab, hsl(${hue} 65% 50%) 15%, var(--color-surface))`,
        color: `color-mix(in oklab, hsl(${hue} 65% 45%) 60%, var(--color-fg))`,
      }}
    >
      {picture ? (
        // `alt` is empty because the disc's own label names the person.
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-full rounded-pill object-cover"
          onError={() => setFailed(src)}
        />
      ) : (
        letters
      )}
    </span>
  )
}

export default Avatar
