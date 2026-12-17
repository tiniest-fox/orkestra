/**
 * Tier 2: a jump to a file whose lines are still on the way keeps that file at the top as
 * the cards around it fill in — and the index names that file throughout, even where the
 * scroller ran out of room and stopped it below the top.
 *
 * happy-dom lays nothing out, so the geometry is stood in for: each card's top is a number
 * a case moves, the scroller's top is 0, and a stubbed `ResizeObserver` is told when cards
 * "grow". `jump` scrolls by the card's top less the scroller's, which is all it reads.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { makeChanges, makeFileChange } from "../../../fixtures"
import ChangesView from "./ChangesView"
import { slicesFor } from "./slices"

const PATHS = ["src/util/mod1.ts", "src/util/mod2.ts", "src/util/mod7.ts"]

/** Where each card's top sits relative to the scroller, by path. */
const tops = new Map<string, number>()

/** Every resize callback the list registered, to tell it cards changed size. */
const resized: (() => void)[] = []

class Sizing {
  constructor(callback: () => void) {
    resized.push(callback)
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

class Never {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const grow = (): void => {
  act(() => {
    for (const callback of resized) callback()
  })
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", Sizing)
  vi.stubGlobal("IntersectionObserver", Never)
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const top = tops.get(this.getAttribute("aria-label") ?? "") ?? 0
    return DOMRect.fromRect({ x: 0, y: top, width: 600, height: 40 })
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  tops.clear()
  resized.length = 0
})

const draw = (): HTMLElement => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChangesView
        changes={{
          id: "t",
          slices: slicesFor(undefined),
          at: "all",
          pick: () => undefined,
          data: makeChanges({
            files: PATHS.map((path) => makeFileChange({ path, omitted: "deferred", hunks: [] })),
          }),
          isError: false,
          error: null,
        }}
        landing={{ path: undefined, land: () => undefined, drop: () => undefined }}
      />
    </QueryClientProvider>,
  )
  const scroller = screen.getByRole("region", { name: "src/util/mod1.ts" }).parentElement
  if (scroller === null) throw new Error("no scroller")
  return scroller
}

/** The index's file rows: its presses named by a basename, which no other press is. */
const indexRows = (): readonly HTMLElement[] =>
  screen.getAllByRole("button").filter((row) => row.textContent.endsWith(".ts"))

/** The index's current row — what the tree highlights. */
const current = (): string | undefined =>
  indexRows().find((row) => row.getAttribute("aria-current") === "true")?.textContent ?? undefined

const pick = (name: string): void => {
  const row = indexRows().find((button) => button.textContent === name)
  if (row === undefined) throw new Error(`no index row ${name}`)
  fireEvent.click(row)
}

describe("a jump to a file whose lines are still loading", () => {
  it("keeps the picked file at the top as the cards above it grow, and the index names it", () => {
    const scroller = draw()
    // The short deferred list runs out of room: the picked card is 325px down after the jump.
    tops.set("src/util/mod7.ts", 325)
    pick("mod7.ts")
    expect(scroller.scrollTop).toBe(325)

    // The jump's own scroll is measured; the card at the top is mod2, but mod7 was picked.
    tops.set("src/util/mod7.ts", 0)
    fireEvent.scroll(scroller)
    expect(current()).toBe("mod7.ts")

    // The cards above fill in and push it 2,920px down: it is jumped to again.
    tops.set("src/util/mod7.ts", 2920)
    grow()
    expect(scroller.scrollTop).toBe(325 + 2920)
    expect(current()).toBe("mod7.ts")
  })

  it("lets go once the reader scrolls by hand", () => {
    const scroller = draw()
    tops.set("src/util/mod7.ts", 100)
    pick("mod7.ts")
    expect(scroller.scrollTop).toBe(100)

    fireEvent.wheel(scroller)
    tops.set("src/util/mod7.ts", 500)
    grow()
    expect(scroller.scrollTop).toBe(100)

    // Measured again: mod7 is below the top now, so the last card at the top is current.
    fireEvent.scroll(scroller)
    expect(current()).toBe("mod2.ts")
  })
})
