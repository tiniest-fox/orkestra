/**
 * Tier 2 (`testing-tiers`): RTL, no network — what each of the header's parts holds.
 *
 * **The failure worth a render test is a press in the wrong cell**, or an empty actions
 * cell drawn where a screen has nothing for it: the title cell holds the way back and the
 * title over its metadata, the presses cell the one action, the one menu and Close, and the
 * actions cell exists only where `actions` is given. Which row the actions sit on is a
 * container query happy-dom cannot evaluate — `e2e/app.spec.ts` measures it. The way out is a
 * link, so a memory router goes around it.
 */

import type { ReactElement } from "react"
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router"
import Button from "./Button"
import ScreenHeader from "./ScreenHeader"

afterEach(cleanup)

/** A router around one component, because a link cannot render outside one. */
const inRouter = (element: ReactElement): void => {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => element }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  render(<RouterProvider router={router} />)
}

/** The header's parts, in source order: title, then the presses' parts that are given. */
const cells = async (): Promise<readonly Element[]> => [
  ...((await screen.findByRole("banner")).firstElementChild?.children ?? []),
]

/** The header part holding the press named `name` — `ScreenHeader`'s `data-slot`. */
const slot = (name: string): string | null | undefined =>
  screen.getByRole("button", { name }).closest("[data-slot]")?.getAttribute("data-slot")

describe("the screen header", () => {
  it("draws no actions cell where there are no actions, with Close at desk", async () => {
    inRouter(<ScreenHeader title="Files" meta={["project checkout", "3 files"]} phone={false} />)
    const [title, presses, ...rest] = await cells()
    expect(rest).toHaveLength(0)
    expect(title).toContainElement(screen.getByRole("heading", { level: 1, name: "Files" }))
    expect(presses).toContainElement(screen.getByRole("link", { name: "Close" }))
    expect(screen.getByText("project checkout").closest("p")?.textContent).toBe(
      "project checkout·3 files",
    )
  })

  it("holds the action, the actions and the last press in parts of their own, in that order after the actions", async () => {
    inRouter(
      <ScreenHeader
        title="A trak"
        meta={["quiet-gold-puffin"]}
        phone={false}
        action={<Button aria-label="Search">Search</Button>}
        menu={<Button aria-label="More options" />}
        actions={<Button>Run mode</Button>}
        last={<Button>Side panel</Button>}
      />,
    )
    await screen.findByRole("banner")
    // jsdom evaluates no container query, so the parts are what say where each press sits.
    expect(slot("Run mode")).toBe("actions")
    expect(slot("Search")).toBe("action")
    expect(slot("Side panel")).toBe("last")
    expect(slot("More options")).toBe("menu")
    expect(screen.getByRole("link", { name: "Close" }).closest("[data-slot]")).toBe(
      screen.getByRole("button", { name: "More options" }).closest("[data-slot]"),
    )
    // Focus order is the one-row header's: actions, action, last, then the menu.
    expect(
      screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent),
    ).toEqual(["Run mode", "Search", "Side panel", "More options"])
  })

  it("goes back on the left on a phone, with no Close", async () => {
    inRouter(<ScreenHeader title="New Goal" meta={["not started"]} phone />)
    const [title] = await cells()
    expect(title?.firstElementChild).toBe(screen.getByRole("link", { name: "Back" }))
    expect(screen.queryByRole("link", { name: "Close" })).toBeNull()
  })

  it("closes by state where it is given a handler", async () => {
    let closed = false
    inRouter(
      <ScreenHeader
        title="Files"
        meta={[]}
        phone={false}
        closeLabel="Close the files"
        onClose={() => {
          closed = true
        }}
      />,
    )
    ;(await screen.findByRole("button", { name: "Close the files" })).click()
    expect(closed).toBe(true)
  })
})
