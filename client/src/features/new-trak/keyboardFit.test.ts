// Tier 1: when the New Trak screen fits itself above a phone's keyboard, and where to.

import { describe, expect, it } from "vitest"
import { keyboardFit } from "./keyboardFit"

describe("the box above the keyboard", () => {
  it("is the visual viewport while the keyboard is up", () => {
    expect(keyboardFit({ height: 376, offsetTop: 120, scale: 1 }, 667)).toEqual({
      top: 120,
      height: 376,
    })
  })

  it("is nothing while both viewports agree", () => {
    expect(keyboardFit({ height: 667, offsetTop: 0, scale: 1 }, 667)).toBeUndefined()
  })

  it("is nothing for a toolbar settling by a few pixels", () => {
    expect(keyboardFit({ height: 620, offsetTop: 0, scale: 1 }, 667)).toBeUndefined()
  })

  it("is nothing on a zoomed page, which shrinks the visual viewport too", () => {
    expect(keyboardFit({ height: 333, offsetTop: 40, scale: 2 }, 667)).toBeUndefined()
  })
})
