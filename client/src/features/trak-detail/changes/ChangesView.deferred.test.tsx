/**
 * Tier 2: the Changes tab drawn from a summary — every card at once from the first answer,
 * and a deferred card's lines asked for only as it nears the view.
 *
 * happy-dom's `IntersectionObserver` never reports anything, so this file puts one in its
 * place that a case can tell a card has come into view; MSW answers the requests a card
 * makes, and records them.
 */

import type { ReactNode } from "react"
import { HttpResponse, http } from "msw"
import { setupServer } from "msw/node"
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { makeChanges, makeFileChange } from "../../../fixtures"
import ChangesView from "./ChangesView"
import { slicesFor } from "./slices"

const ID = "trak-1"
const SLICE = "3"

/** Every observer the list made, so a case can report a card as having come into view. */
const observers: {
  readonly report: (entries: { target: Element; isIntersecting: boolean }[]) => void
  readonly watched: Set<Element>
}[] = []

class Watching {
  readonly watched = new Set<Element>()
  constructor(report: (entries: { target: Element; isIntersecting: boolean }[]) => void) {
    observers.push({ report, watched: this.watched })
  }
  observe(node: Element): void {
    this.watched.add(node)
  }
  unobserve(node: Element): void {
    this.watched.delete(node)
  }
  disconnect(): void {
    this.watched.clear()
  }
}

/** Tells every observer watching the card for `path` that it has come into view. */
const comeIntoView = (path: string): void => {
  const node = screen.getByRole("region", { name: path })
  act(() => {
    for (const { report, watched } of observers)
      if (watched.has(node)) report([{ target: node, isIntersecting: true }])
  })
}

const asked: URL[] = []
let failing = false

const server = setupServer(
  http.get("*/api/traks/:id/changes", ({ request }) => {
    const url = new URL(request.url)
    asked.push(url)
    if (failing) return new HttpResponse(null, { status: 500 })
    return HttpResponse.json(
      makeChanges({
        at: SLICE,
        files: url.searchParams.getAll("path").map((path) => makeFileChange({ path })),
      }),
    )
  }),
)

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" })
})
beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", Watching)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  observers.length = 0
  asked.length = 0
  failing = false
})
afterAll(() => {
  server.close()
})

/** A summary: the first file's lines sent, the second's deferred. */
const SUMMARY = makeChanges({
  at: SLICE,
  files: [
    makeFileChange({ path: "a/first.ts" }),
    makeFileChange({ path: "b/later.ts", omitted: "deferred", hunks: [] }),
  ],
})

const drawn = (): ReactNode => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ChangesView
      changes={{
        id: ID,
        slices: slicesFor(undefined),
        at: SLICE,
        pick: () => undefined,
        data: SUMMARY,
        isError: false,
        error: null,
      }}
      landing={{ path: undefined, land: () => undefined, drop: () => undefined }}
    />
  </QueryClientProvider>
)

describe("ChangesView, drawn from a summary", () => {
  it("draws every card from the first answer and asks for nothing until a card nears the view", async () => {
    render(drawn())

    const first = screen.getByRole("region", { name: "a/first.ts" })
    const later = screen.getByRole("region", { name: "b/later.ts" })
    expect(first.textContent).toContain("changes,")
    expect(later.textContent).toContain("+2 −1")
    expect(later.textContent).toContain("Reading its changes…")
    // A tick for anything that would have been sent.
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(asked).toEqual([])
  })

  it("asks for a deferred card's lines as it nears the view, and draws them", async () => {
    render(drawn())

    comeIntoView("b/later.ts")

    const later = screen.getByRole("region", { name: "b/later.ts" })
    await waitFor(() => expect(later.textContent).toContain("changes,"))
    expect(asked.map((url) => url.searchParams.getAll("path"))).toEqual([["b/later.ts"]])
    expect(asked[0]?.searchParams.get("at")).toBe(SLICE)
  })

  it("says on that card alone that its lines could not be read", async () => {
    failing = true
    render(drawn())

    comeIntoView("b/later.ts")

    const later = screen.getByRole("region", { name: "b/later.ts" })
    await within(later).findByText("Could not read this file's changes.")
    expect(screen.getByRole("region", { name: "a/first.ts" }).textContent).toContain("changes,")
  })
})
