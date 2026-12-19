/**
 * The owner's face on the square's corner is ringed by `Avatar` on the disc itself, so the
 * ring hugs a 14px circle rather than tracing the taller box a wrapper would make.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { makeTrak } from "../../fixtures"
import RowSquare from "./RowSquare"

afterEach(cleanup)

describe("RowSquare", () => {
  it("draws the owner's face at 14px with its ring on the disc", () => {
    render(<RowSquare trak={makeTrak()} tone="neutral" rung={undefined} agents={[]} owner="ada" />)

    const face = screen.getByRole("img", { name: "ada" })
    expect([...face.classList]).toEqual(
      expect.arrayContaining(["size-3.5", "ring-2", "ring-surface", "flex"]),
    )
    expect(face.parentElement?.classList.contains("ring-2")).toBe(false)
  })

  it("draws no face on a row the viewer owns", () => {
    render(
      <RowSquare trak={makeTrak()} tone="neutral" rung={undefined} agents={[]} owner={undefined} />,
    )

    expect(screen.queryByRole("img", { name: "ada" })).toBeNull()
  })
})
