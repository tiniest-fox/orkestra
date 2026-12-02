// Tier 2: New Chat with a host that blocks claude, at desk and at phone width — what the
// slot changes on the page, which `NewChatPage.test.tsx` holds under the public default.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router"
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { setupServer } from "msw/node"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { ModelsDto } from "../../api/types"
import { makeAgent, makeCliUsage, makeHostGit, makeModels } from "../../fixtures"
import { routeTree } from "../../routes"
import type * as Slots from "../../slots"
import { CLAUDE_BLOCK, setStartBlock } from "../../startBlock.support"

vi.mock("../../slots", async (real) => ({
  ...(await real<typeof Slots>()),
  useStartBlock: (await import("../../startBlock.support")).useFakeStartBlock,
}))

const BOTH = makeModels({ default: "opus", allowed: ["opus", "sonnet", "codex/gpt-5.6-sol"] })
const CLAUDE_ONLY = makeModels({ default: "opus", allowed: ["opus", "sonnet"] })

const models = (answer: ModelsDto) => http.get("*/api/models", () => HttpResponse.json(answer))

const server = setupServer(
  http.get("*/api/session", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/git", () => HttpResponse.json(makeHostGit())),
  http.get("*/api/usage", () => HttpResponse.json({ clis: [makeCliUsage()] })),
  http.get("*/api/goals", () => HttpResponse.json({ goals: [] })),
  http.get("*/api/openers", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/agents", () => HttpResponse.json([makeAgent()])),
  http.get("*/api/processes", () => HttpResponse.json({ processes: [] })),
  // Everything behind the drawer put away, so the list's empty state does not say the
  // host's sentence too.
  http.get("*/api/traks", () => HttpResponse.json({ traks: [], archived: 1 })),
  http.get("*/api/health", () => HttpResponse.json({ cwd: "/repo", version: "0.0.0" })),
  http.get("*/api/traks/:id", () => new HttpResponse(null, { status: 404 })),
  http.get("*/api/traks/:id/processes", () => HttpResponse.json({ processes: [] })),
  models(BOTH),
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

const renderChat = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/traks/chat"] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router }
}

const FIELD = "What do you want to know?"
const tile = async (name: string): Promise<HTMLElement> =>
  within(await screen.findByRole("group", { name: "Which model answers" })).getByRole("button", {
    name,
  })

describe.each([
  ["desk", (): void => {}],
  ["phone", atPhone],
])("New Chat with claude blocked, at %s width", (_width, size) => {
  it("keeps the blocked default chosen, with the host's answer in place of the field", async () => {
    size()
    setStartBlock("claude", CLAUDE_BLOCK)
    renderChat()
    const opus = await tile("opus")
    expect(opus).toBeDisabled()
    expect(opus).toHaveAttribute("aria-pressed", "true")
    expect(await tile("sonnet")).toBeDisabled()
    expect(await tile("gpt-5.6-sol")).toBeEnabled()
    expect(await screen.findByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Add Claude credential" })).toHaveAttribute(
      "href",
      CLAUDE_BLOCK.action.href,
    )
    expect(screen.queryByLabelText(FIELD)).toBeNull()
  })

  it("starts a chat on a codex model", async () => {
    size()
    setStartBlock("claude", CLAUDE_BLOCK)
    const sent: { body?: unknown } = {}
    server.use(
      http.post("*/api/traks", async ({ request }) => {
        sent.body = await request.json()
        return HttpResponse.json({ id: "trak-7" }, { status: 202 })
      }),
    )
    renderChat()
    await userEvent.click(await tile("gpt-5.6-sol"))
    await userEvent.type(await screen.findByLabelText(FIELD), "How is export decided?")
    await userEvent.click(screen.getByRole("button", { name: "Start chat" }))
    await waitFor(() => {
      expect(sent.body).toMatchObject({ model: "codex/gpt-5.6-sol" })
    })
  })

  it("sends the person back to the list on arriving with every model blocked", async () => {
    size()
    server.use(models(CLAUDE_ONLY))
    setStartBlock("claude", CLAUDE_BLOCK)
    const { router } = renderChat()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/")
    })
  })

  it("stays open when it becomes blocked, and gives the typed text back when the block lifts", async () => {
    size()
    server.use(models(CLAUDE_ONLY))
    const { router } = renderChat()
    await userEvent.type(await screen.findByLabelText(FIELD), "Keep this")
    act(() => {
      setStartBlock("claude", CLAUDE_BLOCK)
    })
    expect(await screen.findByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
    expect(screen.queryByLabelText(FIELD)).toBeNull()
    expect(router.state.location.pathname).toBe("/traks/chat")
    act(() => {
      setStartBlock("claude", undefined)
    })
    expect(await screen.findByLabelText(FIELD)).toHaveValue("Keep this")
    expect(await tile("opus")).toBeEnabled()
  })
})
