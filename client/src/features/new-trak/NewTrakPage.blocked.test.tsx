// Tier 2: New Trak with a host that blocks claude, at desk and at phone width. The page's
// own guards are `NewTrakPage.test.tsx`'s, under the public default; what is pinned here is
// what the slot changes — which tiles are off, what stands in the field's place, what a
// press can still start, and that the page follows the slot's answer while it is open.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router"
import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { setupServer } from "msw/node"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { AgentDto } from "../../api/types"
import { makeAgent, makeCliUsage, makeHostGit, makeModels } from "../../fixtures"
import { routeTree } from "../../routes"
import type * as Slots from "../../slots"
import { CLAUDE_BLOCK, setStartBlock } from "../../startBlock.support"

vi.mock("../../slots", async (real) => ({
  ...(await real<typeof Slots>()),
  useStartBlock: (await import("../../startBlock.support")).useFakeStartBlock,
}))

const BUILD = makeAgent({ name: "build", model: "opus" })
const PORT = makeAgent({ name: "port", model: "codex/gpt-5.6-sol" })

const library = (agents: readonly AgentDto[]) =>
  http.get("*/api/agents", () => HttpResponse.json(agents))

const server = setupServer(
  http.get("*/api/session", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/git", () => HttpResponse.json(makeHostGit())),
  http.get("*/api/usage", () => HttpResponse.json({ clis: [makeCliUsage()] })),
  http.get("*/api/goals", () => HttpResponse.json({ goals: [] })),
  http.get("*/api/openers", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/models", () => HttpResponse.json(makeModels({ default: "opus" }))),
  http.get("*/api/processes", () => HttpResponse.json({ processes: [] })),
  // Everything behind the drawer put away, so the list's empty state does not say the
  // host's sentence too.
  http.get("*/api/traks", () => HttpResponse.json({ traks: [], archived: 1 })),
  http.get("*/api/health", () => HttpResponse.json({ cwd: "/repo", version: "0.0.0" })),
  http.get("*/api/traks/:id", () => new HttpResponse(null, { status: 404 })),
  http.get("*/api/traks/:id/processes", () => HttpResponse.json({ processes: [] })),
  library([BUILD, PORT]),
)

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" })
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
  setStartBlock("claude", undefined)
  vi.unstubAllGlobals()
  window.localStorage.clear()
})
afterAll(() => {
  server.close()
})

/** `usePhone`'s seam, answering one query at a time (`client-style`). */
const atPhone = (): void => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.startsWith("(max-width"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

const renderNew = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/traks/new"] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router }
}

const FIELD = "What do you want done?"
const compose = (): Promise<HTMLElement> => screen.findByRole("button", { name: /Compose a plan/ })
const tile = (name: string): Promise<HTMLElement> =>
  screen.findByRole("button", { name: new RegExp(`^${name}`) })

describe.each([
  ["desk", (): void => {}],
  ["phone", atPhone],
])("New Trak with claude blocked, at %s width", (_width, size) => {
  it("keeps the blocked default chosen, with the host's answer in place of the field", async () => {
    size()
    setStartBlock("claude", CLAUDE_BLOCK)
    renderNew()
    const plan = await compose()
    await waitFor(() => {
      expect(plan).toBeDisabled()
    })
    expect(plan).toHaveAttribute("aria-pressed", "true")
    expect(await tile("build")).toBeDisabled()
    expect(await tile("port")).toBeEnabled()
    expect(await screen.findByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Add Claude credential" })).toHaveAttribute(
      "href",
      CLAUDE_BLOCK.action.href,
    )
    expect(screen.queryByLabelText(FIELD)).toBeNull()
  })

  it("starts a trak on a codex agent", async () => {
    size()
    setStartBlock("claude", CLAUDE_BLOCK)
    const sent: { body?: unknown } = {}
    server.use(
      http.post("*/api/traks", async ({ request }) => {
        sent.body = await request.json()
        return HttpResponse.json({ id: "trak-7" }, { status: 202 })
      }),
    )
    renderNew()
    await userEvent.click(await tile("port"))
    expect(screen.queryByText(CLAUDE_BLOCK.sentence)).toBeNull()
    await userEvent.type(await screen.findByLabelText(FIELD), "Port the exporter")
    await userEvent.click(screen.getByRole("button", { name: "Start port" }))
    await waitFor(() => {
      expect(sent.body).toMatchObject({ description: "Port the exporter", agent: "port" })
    })
  })

  it("sends the person back to the list on arriving with every choice blocked", async () => {
    size()
    server.use(library([BUILD]))
    setStartBlock("claude", CLAUDE_BLOCK)
    const { router } = renderNew()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/")
    })
  })

  it("stays open when it becomes blocked, and gives the typed text back when the block lifts", async () => {
    size()
    server.use(library([BUILD]))
    const { router } = renderNew()
    await userEvent.type(await screen.findByLabelText(FIELD), "Keep this")
    act(() => {
      setStartBlock("claude", CLAUDE_BLOCK)
    })
    expect(await screen.findByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
    expect(screen.queryByLabelText(FIELD)).toBeNull()
    expect(router.state.location.pathname).toBe("/traks/new")
    act(() => {
      setStartBlock("claude", undefined)
    })
    expect(await screen.findByLabelText(FIELD)).toHaveValue("Keep this")
    expect(await compose()).toBeEnabled()
  })
})
