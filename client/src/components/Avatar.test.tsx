/**
 * The disc's box: a true circle of its size at every size, and a ring that is drawn on the
 * disc itself so it cannot trace a taller box around it.
 *
 * Asserted by class, because happy-dom lays nothing out and every box measures 0. The
 * classes are the box: `flex` rather than `inline-flex` keeps the disc out of a line box,
 * `shrink-0` keeps a flex row from squeezing it, and one `size-*` gives it its width and
 * height together.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import Avatar from "./Avatar"

afterEach(cleanup)

const SIZES = [
  ["xs", "size-3.5"],
  ["sm", "size-4"],
  ["md", "size-5"],
  ["lg", "size-7"],
] as const

describe("Avatar", () => {
  it.each(SIZES)("at %s is a fixed %s circle that nothing stretches or shrinks", (size, box) => {
    render(<Avatar who="ada" size={size} />)

    const disc = screen.getByRole("img", { name: "ada" })
    expect([...disc.classList]).toEqual(
      expect.arrayContaining([
        "flex",
        "shrink-0",
        "rounded-pill",
        "items-center",
        "justify-center",
        box,
      ]),
    )
    expect(disc.classList.contains("inline-flex")).toBe(false)
    expect(disc.classList.contains("ring-2")).toBe(false)
  })

  it.each(SIZES)("at %s with a ring draws it on the disc, at the same %s box", (size, box) => {
    const { container } = render(
      <div>
        <Avatar who="ada" size={size} ring />
      </div>,
    )

    const disc = screen.getByRole("img", { name: "ada" })
    expect([...disc.classList]).toEqual(
      expect.arrayContaining(["ring-2", "ring-surface", "flex", "shrink-0", box]),
    )
    // The ring's box is the disc's box: nothing around the disc carries one.
    expect(container.querySelectorAll(".ring-2")).toHaveLength(1)
  })
})
