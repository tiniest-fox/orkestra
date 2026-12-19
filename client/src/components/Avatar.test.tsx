/**
 * The disc's box: a true circle of its size at every size, and a ring that is drawn on the
 * disc itself so it cannot trace a taller box around it.
 *
 * Asserted by class, because happy-dom lays nothing out and every box measures 0. The
 * classes are the box: `flex` rather than `inline-flex` keeps the disc out of a line box,
 * `shrink-0` keeps a flex row from squeezing it, and one `size-*` gives it its width and
 * height together.
 *
 * And the picture a host's `personPicture` slot gives: drawn inside the disc when there is
 * an address, and the initials when there is none or the image fails to load.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type * as Slots from "../slots"
import Avatar from "./Avatar"

/* A host's picture where a test fills the slot; `undefined`, the public default, everywhere
   else. Read at render through the getter, so each test picks its build. */
const slot = vi.hoisted((): { picture: ((login: string) => string | undefined) | undefined } => ({
  picture: undefined,
}))
vi.mock("../slots", async (real) => ({
  ...(await real<typeof Slots>()),
  get personPicture() {
    return slot.picture
  },
}))

afterEach(() => {
  cleanup()
  slot.picture = undefined
})

const HOST = (login: string): string => `/api/people/${login}/picture`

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

describe("Avatar's picture", () => {
  it("draws the initials and no image under the public default", () => {
    const { container } = render(<Avatar who="ada lovelace" />)

    expect(screen.getByRole("img", { name: "ada lovelace" }).textContent).toBe("AL")
    expect(container.querySelector("img")).toBeNull()
  })

  it("draws the host's address inside the disc, which keeps its label", () => {
    slot.picture = HOST
    const { container } = render(<Avatar who="ada" />)

    const disc = screen.getByRole("img", { name: "ada" })
    expect(disc.getAttribute("title")).toBe("ada")
    const picture = container.querySelector("img")
    expect(picture?.getAttribute("src")).toBe("/api/people/ada/picture")
    expect(picture?.getAttribute("alt")).toBe("")
    expect(disc.contains(picture)).toBe(true)
  })

  it("falls back to the initials when the image fails to load", () => {
    slot.picture = HOST
    const { container } = render(<Avatar who="ada lovelace" />)

    const picture = container.querySelector("img")
    expect(picture).not.toBeNull()
    if (picture !== null) fireEvent.error(picture)

    expect(container.querySelector("img")).toBeNull()
    expect(screen.getByRole("img", { name: "ada lovelace" }).textContent).toBe("AL")
  })

  it("tries again for a different person after a failure", () => {
    slot.picture = HOST
    const { container, rerender } = render(<Avatar who="ada" />)
    const failed = container.querySelector("img")
    if (failed !== null) fireEvent.error(failed)
    expect(container.querySelector("img")).toBeNull()

    rerender(<Avatar who="grace" />)

    expect(container.querySelector("img")?.getAttribute("src")).toBe("/api/people/grace/picture")
  })

  it("draws the initials for a login the host has no picture for", () => {
    slot.picture = (login) => (login === "ada" ? HOST(login) : undefined)
    const { container } = render(<Avatar who="grace hopper" />)

    expect(container.querySelector("img")).toBeNull()
    expect(screen.getByRole("img", { name: "grace hopper" }).textContent).toBe("GH")
  })
})
