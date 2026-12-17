/**
 * Tier 2: `useKeyboardFit` sees a keyboard where Safari on iOS shrinks `innerHeight` along
 * with the visual viewport. happy-dom has no `visualViewport`, so the test lays a stand-in
 * on `window` and fires its `resize` as a keyboard opening would.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, renderHook } from "@testing-library/react"
import { useKeyboardFit } from "./useKeyboardFit"

const SCREEN = 667

const viewport = Object.assign(new EventTarget(), { height: SCREEN, offsetTop: 0, scale: 1 })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document.documentElement, "clientHeight")
  Object.assign(viewport, { height: SCREEN, offsetTop: 0 })
})

/** A keyboard opening the way iOS reports it: `innerHeight` follows the visual viewport. */
const openKeyboard = (): void => {
  Object.assign(viewport, { height: 376, offsetTop: 120 })
  vi.stubGlobal("innerHeight", 376)
  viewport.dispatchEvent(new Event("resize"))
}

describe("fitting New Trak above a phone's keyboard", () => {
  it("fits the visual viewport when iOS shrinks innerHeight with it", () => {
    vi.stubGlobal("visualViewport", viewport)
    vi.stubGlobal("innerHeight", SCREEN)
    Object.defineProperty(document.documentElement, "clientHeight", {
      configurable: true,
      value: SCREEN,
    })
    const { result } = renderHook(() => useKeyboardFit(true))
    expect(result.current.fit).toBeUndefined()

    act(openKeyboard)
    expect(result.current.fit).toEqual({ top: 120, height: 376 })
  })

  it("fits nothing off a phone", () => {
    vi.stubGlobal("visualViewport", viewport)
    Object.defineProperty(document.documentElement, "clientHeight", {
      configurable: true,
      value: SCREEN,
    })
    const { result } = renderHook(() => useKeyboardFit(false))
    act(openKeyboard)
    expect(result.current.fit).toBeUndefined()
  })
})
