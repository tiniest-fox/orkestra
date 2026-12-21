/**
 * Tier 2 (`testing-tiers`): RTL, no network — a row of a trak the viewer does not own.
 *
 * The failures worth a render test: the owner's face missing from the square, the owner
 * drawn twice, and a gate the viewer cannot answer offering a press or saying it needs
 * them. A row the viewer owns must draw none of it.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router"
import type { PersonDto, TrakSummaryDto } from "../../api/types"
import { makePullRequestSummary, makeTrak } from "../../fixtures"
import { pullRung, type Rungs } from "./pullRung"
import TrakRow from "./TrakRow"

afterEach(cleanup)

const people: readonly PersonDto[] = [
  { user: "gh:1", login: "maya", name: "Maya Okafor" },
  { user: "gh:2", login: "jun", name: "Jun Park" },
]

const GATE: TrakSummaryDto["state"] = {
  _tag: "AwaitingHuman",
  gate: 3,
  step: 1,
  kind: "approval",
}

/** The row inside a router, because its title is a link. */
const drawn = async (trak: TrakSummaryDto, rungs?: Rungs): Promise<void> => {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <ul>
          <TrakRow
            trak={trak}
            band={[]}
            rungs={rungs}
            agents={[]}
            phone={false}
            stacked={false}
            people={people}
            files={undefined}
          />
        </ul>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  // A finished row offers Archive, whose press reads the query client.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  await screen.findByText(trak.description)
}

describe("a row the viewer does not own", () => {
  it("wears the owner's face on its square, and leaves the owner out of the faces after the title", async () => {
    await drawn(
      makeTrak({
        description: "Session cookies",
        owner: "gh:1",
        level: "watch",
        sharedWith: ["gh:1", "gh:2"],
      }),
    )
    expect(screen.getByTitle("@maya’s trak")).toBeDefined()
    expect(screen.getByRole("img", { name: "maya" })).toBeDefined()
    expect(screen.getByRole("img", { name: "In it: @jun" })).toBeDefined()
  })

  it("at a gate it cannot drive, says it waits on the owner and offers no press", async () => {
    await drawn(
      makeTrak({ description: "Session cookies", state: GATE, owner: "gh:1", level: "watch" }),
    )
    expect(screen.getByText("Waiting on @maya")).toBeDefined()
    expect(screen.queryByRole("link", { name: /^Review/u })).toBeNull()
  })

  it("at a gate a driver holds, keeps the face and the live press", async () => {
    await drawn(
      makeTrak({ description: "Session cookies", state: GATE, owner: "gh:1", level: "drive" }),
    )
    expect(screen.getByTitle("@maya’s trak")).toBeDefined()
    expect(screen.getByRole("link", { name: "Review — Session cookies" })).toBeDefined()
    expect(screen.queryByText("Waiting on @maya")).toBeNull()
  })
})

describe("a row the viewer owns", () => {
  it("wears no face on its square, and keeps its press", async () => {
    await drawn(
      makeTrak({ description: "Session cookies", state: GATE, owner: "gh:1", level: "owner" }),
    )
    expect(screen.queryByTitle("@maya’s trak")).toBeNull()
    expect(screen.queryByRole("img", { name: "maya" })).toBeNull()
    expect(screen.getByRole("link", { name: "Review — Session cookies" })).toBeDefined()
  })
})

describe("a finished root auto-merge is merging", () => {
  const auto = makeTrak({
    id: "am",
    description: "Lazy thumbnails",
    state: { _tag: "Finished" },
    branchMoved: true,
    autoMerge: { sentBack: 0, limit: 3 },
  })

  it("says Auto-merge ahead of the rung's phrase and the pull request's number", async () => {
    const pull = makePullRequestSummary({ number: 725, checks: "running" })
    await drawn(auto, new Map([["am", pullRung(pull)]]))
    expect(screen.getByText("Auto-merge · Checks running · #725")).toBeDefined()
    expect(screen.getByRole("img", { name: "Auto-merge" })).toBeDefined()
  })

  it("says how many sends it spent once stopped, and draws no disc", async () => {
    await drawn({ ...auto, autoMerge: { sentBack: 2, limit: 3, stopped: { _tag: "Blocked" } } })
    expect(screen.getByText("Auto-merge stopped after 2 sends · Ready to merge")).toBeDefined()
    expect(screen.queryByRole("img", { name: "Auto-merge" })).toBeNull()
  })
})
