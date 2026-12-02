// Tier 2: the doors to a new trak on the list, with a host that blocks claude — the app
// bar's New Chat and New Trak, the phone dock's two halves, `NothingOpen`'s New Trak, the
// git bar's Resolve in a Trak, and the empty list. `TraksListPage.test.tsx` holds the same
// doors under the public default, where they are links.

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router"
import { setupServer } from "msw/node"
import { http, HttpResponse } from "msw"
import type { AgentDto, ModelsDto } from "../../api/types"
import { makeAgent, makeCliUsage, makeHostGit, makeModels, makeTrak } from "../../fixtures"
import { routeTree } from "../../routes"
import type * as Slots from "../../slots"
import { CLAUDE_BLOCK, setStartBlock } from "../../startBlock.support"

vi.mock("../../slots", async (real) => ({
  ...(await real<typeof Slots>()),
  useStartBlock: (await import("../../startBlock.support")).useFakeStartBlock,
}))

/** Every agent and the default on Claude, as the request's case has it. */
const CLAUDE_AGENTS: AgentDto[] = [makeAgent(), makeAgent({ name: "review", model: "sonnet" })]
const CLAUDE_MODELS: ModelsDto = makeModels({ default: "opus", allowed: ["opus", "sonnet"] })

const library = (agents: AgentDto[], models: ModelsDto) => [
  http.get("*/api/agents", () => HttpResponse.json(agents)),
  http.get("*/api/models", () => HttpResponse.json(models)),
]

const server = setupServer(
  http.get("*/api/session", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/git", () => HttpResponse.json(makeHostGit())),
  http.get("*/api/usage", () => HttpResponse.json({ clis: [makeCliUsage()] })),
  http.get("*/api/processes", () => HttpResponse.json({ processes: [] })),
  http.get("*/api/goals", () => HttpResponse.json({ goals: [] })),
  http.get("*/api/openers", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/traks", () => HttpResponse.json({ traks: [], archived: 0 })),
  http.get("*/api/pull-requests", () => HttpResponse.json({ entries: [] })),
  http.get("*/api/traks/:id/processes", () => HttpResponse.json({ processes: [] })),
  // The phone's bar names the project.
  http.get("*/api/health", () => HttpResponse.json({ cwd: "/repo", version: "0.0.0" })),
  ...library(CLAUDE_AGENTS, CLAUDE_MODELS),
)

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

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" })
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
  setStartBlock("claude", undefined)
  vi.unstubAllGlobals()
})
afterAll(() => {
  server.close()
})

const renderList = (): void => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

/** A door turned off: a muted button, never a link to its page. */
const offDoor = (name: string): Promise<HTMLElement> =>
  screen.findByRole("button", { name, expanded: false })

describe("the app bar's doors, with claude blocked", () => {
  it("are muted, and each opens the host's answer on a press and shuts on the next", async () => {
    setStartBlock("claude", CLAUDE_BLOCK)
    renderList()
    const chat = await offDoor("New Chat")
    const trak = await offDoor("New Trak")
    expect(chat).toHaveAttribute("aria-disabled", "true")
    expect(trak).toHaveAttribute("aria-disabled", "true")
    expect(screen.queryByRole("link", { name: "New Trak" })).toBeNull()

    fireEvent.click(trak)
    const popover = screen.getByRole("dialog", { name: "Add Claude credential" })
    expect(within(popover).getByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
    expect(within(popover).getByRole("link", { name: "Add Claude credential" })).toHaveAttribute(
      "href",
      CLAUDE_BLOCK.action.href,
    )
    fireEvent.click(trak)
    expect(screen.queryByRole("dialog", { name: "Add Claude credential" })).toBeNull()
  })

  it("shut the popover on a press anywhere else", async () => {
    setStartBlock("claude", CLAUDE_BLOCK)
    renderList()
    fireEvent.click(await offDoor("New Chat"))
    expect(screen.getByRole("dialog", { name: "Add Claude credential" })).toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole("dialog", { name: "Add Claude credential" })).toBeNull()
  })

  it("turn back into links when the host stops blocking, with no reload", async () => {
    setStartBlock("claude", CLAUDE_BLOCK)
    renderList()
    await offDoor("New Trak")
    act(() => {
      setStartBlock("claude", undefined)
    })
    expect(await screen.findByRole("link", { name: "New Trak" })).toHaveAttribute(
      "href",
      "/traks/new",
    )
    expect(screen.getByRole("link", { name: "New Chat" })).toBeInTheDocument()
  })

  it("leave a door on while its page offers one codex choice", async () => {
    server.use(
      ...library(
        [...CLAUDE_AGENTS, makeAgent({ name: "port", model: "codex/gpt-5.6-sol" })],
        CLAUDE_MODELS,
      ),
    )
    setStartBlock("claude", CLAUDE_BLOCK)
    renderList()
    expect(await screen.findByRole("link", { name: "New Trak" })).toBeInTheDocument()
    expect(await offDoor("New Chat")).toBeInTheDocument()
  })

  it("are links under the public default", async () => {
    renderList()
    expect(await screen.findByRole("link", { name: "New Trak" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "New Chat" })).toBeInTheDocument()
  })
})

describe("the empty list, with a door off", () => {
  it("is the host's action rather than a pointer at New Trak", async () => {
    setStartBlock("claude", CLAUDE_BLOCK)
    renderList()
    expect(await screen.findByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
    expect(screen.getByText("No traks yet")).toBeInTheDocument()
    const main = screen.getByRole("main")
    expect(within(main).getByRole("link", { name: "Add Claude credential" })).toHaveAttribute(
      "href",
      CLAUDE_BLOCK.action.href,
    )
    expect(screen.queryByText(/Press New Trak to start one/)).toBeNull()
  })

  it("is the ordinary one when no door is off", async () => {
    renderList()
    expect(await screen.findByText(/Press New Trak to start one/)).toBeInTheDocument()
  })
})

describe("the list's other doors to New Trak, with claude blocked", () => {
  it("mutes NothingOpen's New Trak, which opens the host's answer", async () => {
    server.use(http.get("*/api/traks", () => HttpResponse.json({ traks: [], archived: 2 })))
    setStartBlock("claude", CLAUDE_BLOCK)
    renderList()
    await screen.findByText("Nothing in hand")
    const main = screen.getByRole("main")
    const door = await within(main).findByRole("button", { name: "New Trak" })
    expect(door).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(door)
    expect(within(main).getByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
  })

  it("mutes Resolve in a Trak, which opens the host's answer and not the page", async () => {
    server.use(
      http.get("*/api/traks", () => HttpResponse.json({ traks: [makeTrak()], archived: 0 })),
      http.get("*/api/git", () =>
        HttpResponse.json(makeHostGit({ upstream: { name: "origin/main", ahead: 1, behind: 4 } })),
      ),
      http.post("*/api/git/reconcile", () =>
        HttpResponse.json(
          { _tag: "Conflict", files: ["README.md"], description: "Merge and resolve." },
          { status: 409 },
        ),
      ),
    )
    setStartBlock("claude", CLAUDE_BLOCK)
    renderList()
    const bar = await screen.findByRole("contentinfo", { name: "Project checkout" })
    fireEvent.click(await within(bar).findByRole("button", { name: "Reconcile" }))
    const resolve = await within(bar).findByRole("button", { name: "Resolve in a Trak" })
    expect(resolve).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(resolve)
    expect(within(bar).getByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
    expect(screen.queryByLabelText("What do you want done?")).toBeNull()
  })
})

describe("the phone dock, with claude blocked", () => {
  it("mutes both halves of the pill, each opening the host's answer", async () => {
    atPhone()
    setStartBlock("claude", CLAUDE_BLOCK)
    renderList()
    const dock = await screen.findByRole("navigation", { name: "Start a trak" })
    const trak = await within(dock).findByRole("button", { name: "New Trak" })
    const chat = within(dock).getByRole("button", { name: "New Chat" })
    expect(trak).toHaveAttribute("aria-disabled", "true")
    expect(chat).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(chat)
    expect(within(dock).getByText(CLAUDE_BLOCK.sentence)).toBeInTheDocument()
    fireEvent.click(chat)
    expect(within(dock).queryByText(CLAUDE_BLOCK.sentence)).toBeNull()
  })

  it("turns a half back into a link when the block lifts", async () => {
    atPhone()
    setStartBlock("claude", CLAUDE_BLOCK)
    renderList()
    const dock = await screen.findByRole("navigation", { name: "Start a trak" })
    await within(dock).findByRole("button", { name: "New Trak" })
    act(() => {
      setStartBlock("claude", undefined)
    })
    expect(await within(dock).findByRole("link", { name: "New Trak" })).toBeInTheDocument()
    expect(within(dock).getByRole("link", { name: "New Chat" })).toBeInTheDocument()
  })
})
