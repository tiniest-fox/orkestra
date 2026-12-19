/**
 * Each face in the stack is ringed by `Avatar` on the disc itself, never by a wrapper —
 * a wrapper around a disc is a taller box than the disc, and its ring an oval apart from it.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import FaceStack from "./FaceStack"

afterEach(cleanup)

describe("FaceStack", () => {
  it("rings every face on its own disc and nowhere else", () => {
    const { container } = render(<FaceStack logins={["ada", "grace", "linus"]} max={2} size="sm" />)

    const faces = container.querySelectorAll("[aria-label='ada'], [aria-label='grace']")
    expect(faces).toHaveLength(2)
    for (const face of faces) {
      expect([...face.classList]).toEqual(
        expect.arrayContaining(["ring-2", "ring-surface", "size-4"]),
      )
    }
    expect(container.querySelectorAll(".ring-2")).toHaveLength(2)
    expect(screen.getByRole("img", { name: "In it: @ada, @grace, @linus" }).textContent).toContain(
      "+1",
    )
  })
})
