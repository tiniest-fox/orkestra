// Tier 2: New Trak with a host that blocks claude, at desk and at phone width. The page's
// own guards are `NewTrakPage.test.tsx`'s, under the public default; what is pinned here is
// what the slot changes — which agents are off, what stands over the field, what can still
// be started, and that the page follows the slot's answer while it is open.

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

const FIELD = "What are we working on?"
const field = (): Promise<HTMLElement> => screen.findByRole("textbox", { name: FIELD })
const offer = (name: string): Promise<HTMLElement> =>
  screen.findByRole("button", { name: new RegExp(`^@${name}`) })

describe.each([
  ["desk", (): void => {}],
  ["phone", atPhone],
])("New Trak with claude blocked, at %s width", (_width, size) => {
  it("puts the host's answer over the field and shuts the send to the orchestrator", async () => {
    size()
    setStartBlock("claude", CLAUDE_BLOCK)
    renderNew()
    expect(await screen.findByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Add Claude credential" })).toHaveAttribute(
      "href",
      CLAUDE_BLOCK.action.href,
    )
    await userEvent.type(await field(), "Add a --json flag")
    expect(screen.getByRole("button", { name: "Start trak" })).toBeDisabled()
  })

  it("turns the blocked agents off in the picker, and starts one on codex", async () => {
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
    await userEvent.type(await field(), "@")
    expect(await offer("build")).toBeDisabled()
    await userEvent.click(await offer("port"))
    expect(screen.queryByText(CLAUDE_BLOCK.sentence)).toBeNull()
    await userEvent.type(await field(), "Port the exporter")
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

  it("stays open when it becomes blocked, and keeps what was typed", async () => {
    size()
    server.use(library([BUILD]))
    const { router } = renderNew()
    await userEvent.type(await field(), "Keep this")
    act(() => {
      setStartBlock("claude", CLAUDE_BLOCK)
    })
    expect(await screen.findByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
    expect(await field()).toHaveValue("Keep this")
    expect(router.state.location.pathname).toBe("/traks/new")
    act(() => {
      setStartBlock("claude", undefined)
    })
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Start trak" })).toBeEnabled()
    })
  })
})
