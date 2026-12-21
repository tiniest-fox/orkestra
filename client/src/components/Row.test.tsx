/**
 * Tier 2: the row's open marking, by role and by the layers that draw it. Nothing here
 * computes style — Tailwind's utilities are built by the Vite plugin — so the assertions
 * are on which layer carries the ground, the bar and the hover tint.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import Row, { ROW_OPEN, ROW_SHUT } from "./Row"

afterEach(cleanup)

/** The row itself — the `<li>`'s first child, which carries the shape and the state. */
const row = (): HTMLElement => {
  const shape = screen.getByRole("listitem").firstElementChild
  if (!(shape instanceof HTMLElement)) throw new Error("the row has no body")
  return shape
}

describe("Row", () => {
  it("draws an open row's ground and its accent bar, and keeps the hover tint over the ground", () => {
    render(
      <ul>
        <Row open>One trak</Row>
      </ul>,
    )
    const classes = row().classList
    expect(row()).toHaveAttribute("data-open")
    // The ground is the row's own background, the bar its `::after` at the left edge.
    expect(classes).toContain("bg-surface-2/50")
    expect(classes).toContain("after:left-0")
    expect(classes).toContain("after:w-0.75")
    expect(classes).toContain("after:bg-accent")
    // The tint is a layer over the ground rather than a second background replacing it.
    expect(classes).toContain("hover:before:bg-hover-row")
    expect(classes).toContain("isolate")
    expect(classes).not.toContain("hover:bg-hover-row")
  })

  it("draws a row that is not open with the hover tint alone", () => {
    render(
      <ul>
        <Row>One trak</Row>
      </ul>,
    )
    expect(row()).not.toHaveAttribute("data-open")
    expect(row().classList).toContain("hover:bg-hover-row")
    expect(row().classList).not.toContain("after:bg-accent")
  })

  // A host marks its own lines with the exported strings, so they must be what `Row` draws.
  it("carries every class of the exported open and shut strings", () => {
    render(
      <ul>
        <Row open>One trak</Row>
      </ul>,
    )
    for (const name of ROW_OPEN.split(" ")) expect(row().classList).toContain(name)
    cleanup()
    render(
      <ul>
        <Row>One trak</Row>
      </ul>,
    )
    for (const name of ROW_SHUT.split(" ")) expect(row().classList).toContain(name)
  })
})
