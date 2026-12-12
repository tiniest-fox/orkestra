import { describe, expect, it } from "vitest"
import { composeClosed } from "./useComposeTalk"

/** The bar is open in every state; only the viewer's level shuts it, and at rest the word
 *  re-enters the trak, which is the driver's to do. */
describe("composeClosed", () => {
  it("opens the bar to a driver at rest", () => {
    expect(composeClosed({ chats: true, drives: true }, true)).toBeUndefined()
  })

  it("opens the bar to an asker while the trak is not at rest", () => {
    expect(composeClosed({ chats: true, drives: false }, false)).toBeUndefined()
  })

  it("shuts the bar to an asker at rest", () => {
    expect(composeClosed({ chats: true, drives: false }, true)).toBe(
      "You can talk to this trak, not send it back",
    )
  })

  it("shuts the bar to a watcher everywhere", () => {
    expect(composeClosed({ chats: false, drives: false }, false)).toBe(
      "You can watch this trak, not talk to it",
    )
  })
})
