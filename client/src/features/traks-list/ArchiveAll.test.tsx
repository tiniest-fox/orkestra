/**
 * Tier 2 (`testing-tiers`): *Merged*'s *Archive all*, drawn by the real `TrakSections`
 * and pressed through the real hook and transport, against MSW.
 *
 * `TrakSections` rather than the page, because the rail form is the page's wide-drawer
 * flag and here it is a prop. Each close the fake receives is recorded, so a test asserts
 * one request per trak rather than a call order.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router"
import { setupServer } from "msw/node"
import { http, HttpResponse } from "msw"
import type { TrakSummaryDto } from "../../api/types"
import { makeParent, makePullRequestSummary, makeTrak } from "../../fixtures"
import { pullRung, type Rungs } from "./pullRung"
import TrakSections from "./TrakSections"

const closed: string[] = []
/** The ids the route refuses, and how. */
const refuse = new Map<string, { readonly _tag: string }>()

const server = setupServer(
  http.post("*/api/traks/:id/close", ({ params }) => {
    const id = String(params["id"])
    const refusal = refuse.get(id)
    if (refusal !== undefined) return HttpResponse.json(refusal, { status: 409 })
    closed.push(id)
    return new HttpResponse(null, { status: 204 })
  }),
  // A row asks its checkout's processes and uncommitted files: none.
  http.get("*/api/traks/:id/processes", () => HttpResponse.json({ processes: [] })),
)

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" })
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
  closed.length = 0
  refuse.clear()
})
afterAll(() => {
  server.close()
})

const ROOT = "aaaaaaaa-2222-4333-8444-555555555555"
const PIECE = "aaaaaaaa-2222-4333-8444-666666666666"
const OTHER = "bbbbbbbb-2222-4333-8444-555555555555"
const RUNNING = "cccccccc-2222-4333-8444-555555555555"
const UNMERGED = "dddddddd-2222-4333-8444-555555555555"

const done = (id: string, description: string, over: Partial<TrakSummaryDto> = {}) =>
  makeTrak({ id, description, state: { _tag: "Finished" }, branch: `trak/${id}`, ...over })

const MERGED = pullRung(makePullRequestSummary({ state: "merged" }))
const OPEN = pullRung(makePullRequestSummary({ state: "open" }))

/** Two merged groups — one with a finished piece on its band — and one finished trak whose
 *  pull request is still open, filed elsewhere. */
const traks: readonly TrakSummaryDto[] = [
  done(ROOT, "move the Asana task to Done"),
  done(PIECE, "write the changelog line", { parent: makeParent({ id: ROOT, step: 1, child: 0 }) }),
  done(OTHER, "rename the settings route"),
  done(UNMERGED, "draw the empty state"),
]
const rungs: Rungs = new Map([
  [ROOT, MERGED],
  [PIECE, MERGED],
  [OTHER, MERGED],
  [UNMERGED, OPEN],
  [RUNNING, MERGED],
])

const drawn = (list: readonly TrakSummaryDto[], { rail = false, phone = false } = {}) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <TrakSections
          traks={list}
          archived={0}
          rungs={rungs}
          agents={[]}
          phone={phone}
          stacked={false}
          rail={rail}
          trakOff={undefined}
          people={undefined}
          files={undefined}
          open={undefined}
        />
      ),
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return queryClient
}

const NAME = "Archive all merged traks"
const archiveAll = () => screen.queryByRole("button", { name: NAME })
const pressAll = () => {
  fireEvent.click(screen.getByRole("button", { name: NAME }))
}

describe("Archive all — where it is drawn", () => {
  it("draws on the Merged header and on no other", async () => {
    drawn(traks)
    await screen.findByRole("list", { name: "Merged" })
    expect(screen.getAllByRole("button", { name: "Archive all merged traks" })).toHaveLength(1)
    // Beside the lid, not inside it: pressing it neither folds the section nor nests.
    expect(archiveAll()?.closest("[aria-expanded]")).toBeNull()
    pressAll()
    expect(screen.getByRole("list", { name: "Merged" })).toBeDefined()
    expect(screen.getByRole("button", { name: /^Merged/ }).getAttribute("aria-expanded")).toBe(
      "true",
    )
  })

  it("is not drawn in the rail form", async () => {
    drawn(traks, { rail: true })
    await screen.findByRole("list", { name: "Merged" })
    expect(archiveAll()).toBeNull()
  })
})

describe("Archive all — the run", () => {
  it("archives every trak in the section once confirmed, the piece before its root", async () => {
    const cache = drawn(traks)
    const swept: unknown[] = []
    const invalidate = cache.invalidateQueries.bind(cache)
    cache.invalidateQueries = (filters) => {
      swept.push(filters?.queryKey)
      return invalidate(filters)
    }
    await screen.findByRole("list", { name: "Merged" })
    pressAll()
    const panel = screen.getByRole("dialog", { name: "Archive 3 traks?" })
    expect(within(panel).getByText(/The merge commits stay\./)).toBeDefined()
    fireEvent.click(within(panel).getByRole("button", { name: "Archive all" }))

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect([...closed].sort()).toEqual([OTHER, PIECE, ROOT].sort())
    expect(closed.indexOf(PIECE)).toBeLessThan(closed.indexOf(ROOT))
    expect(closed).not.toContain(UNMERGED)
    expect(swept).toContainEqual(["traks"])
  })

  it("archives nothing when the confirmation is cancelled", async () => {
    drawn(traks)
    await screen.findByRole("list", { name: "Merged" })
    pressAll()
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("dialog")).toBeNull()

    pressAll()
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(closed).toEqual([])
  })

  it("reports a refused archive and still archives the rest", async () => {
    refuse.set(PIECE, { _tag: "NotFinished" })
    drawn(traks)
    await screen.findByRole("list", { name: "Merged" })
    pressAll()
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Archive all" }))

    const report = await screen.findByRole("alert", { name: "Not archived" })
    expect(within(report).getByText("write the changelog line")).toBeDefined()
    expect(within(report).getByText("That trak has not finished.")).toBeDefined()
    expect([...closed].sort()).toEqual([OTHER, ROOT].sort())
  })

  it("leaves a running trak alone and says so", async () => {
    drawn([...traks, done(RUNNING, "bump the lockfile", { running: true })])
    await screen.findByRole("list", { name: "Merged" })
    pressAll()
    const panel = screen.getByRole("dialog")
    expect(within(panel).getByText(/1 running is left alone\./)).toBeDefined()
    fireEvent.click(within(panel).getByRole("button", { name: "Archive all" }))

    const report = await screen.findByRole("alert", { name: "Not archived" })
    expect(within(report).getByText("bump the lockfile")).toBeDefined()
    expect(closed).not.toContain(RUNNING)
    expect(closed).toHaveLength(3)
  })
})

describe("Archive all — a Merged pile on the idle shelf", () => {
  /** Every group left for days: the section is a line on the shelf rather than a header. */
  const idle = traks.map((trak) => makeTrak({ ...trak, idle: true }))

  it("draws on the Merged line beside its toggle, and archives every member", async () => {
    drawn(idle)
    const shelf = await screen.findByRole("list", { name: "Idle" })
    // The pile is not a header of its own any more.
    expect(screen.queryByRole("list", { name: "Merged" })).toBeNull()
    const press = within(shelf).getByRole("button", { name: NAME })
    expect(press.closest("[aria-expanded]")).toBeNull()
    expect(screen.getAllByRole("button", { name: NAME })).toHaveLength(1)

    fireEvent.click(press)
    // The line's own lid did not open.
    expect(
      within(shelf)
        .getByRole("button", { name: /^Merged/ })
        .getAttribute("aria-expanded"),
    ).toBe("false")
    const panel = screen.getByRole("dialog", { name: "Archive 3 traks?" })
    fireEvent.click(within(panel).getByRole("button", { name: "Archive all" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect([...closed].sort()).toEqual([OTHER, PIECE, ROOT].sort())
  })

  it("is not drawn on the shelf in the rail form", async () => {
    drawn(idle, { rail: true })
    await screen.findByRole("list", { name: "Idle" })
    expect(archiveAll()).toBeNull()
  })
})

describe("Archive all — a report nobody was looking at", () => {
  /**
   * The panel shut mid-run: the refusal that lands afterwards opens it again, and a press
   * on the header shows the report rather than clearing it.
   */
  it("opens the report again when a run it was shut on ends with a refusal", async () => {
    let release: (() => void) | undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    server.use(
      http.post("*/api/traks/:id/close", async ({ params }) => {
        const id = String(params["id"])
        if (id === PIECE) {
          await held
          return HttpResponse.json({ _tag: "NotFinished" }, { status: 409 })
        }
        closed.push(id)
        return new HttpResponse(null, { status: 204 })
      }),
    )
    drawn(traks)
    await screen.findByRole("list", { name: "Merged" })
    pressAll()
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Archive all" }))
    // Shut while the run is still out.
    await screen.findByRole("button", { name: /^Archiving/ })
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("dialog")).toBeNull()

    release?.()
    const report = await screen.findByRole("alert", { name: "Not archived" })
    expect(within(report).getByText("write the changelog line")).toBeDefined()
    expect(within(report).getByText("That trak has not finished.")).toBeDefined()

    // Shut it, and press again: the report is still the last run's, not cleared.
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    expect(screen.queryByRole("dialog")).toBeNull()
    pressAll()
    expect(screen.getByRole("alert", { name: "Not archived" })).toBeDefined()
    expect([...closed].sort()).toEqual([OTHER, ROOT].sort())
  })
})
