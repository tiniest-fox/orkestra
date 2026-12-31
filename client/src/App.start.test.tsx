/**
 * Tier 2: the whole app drawn before its engine answers, and its handover to the live page.
 *
 * What is asserted is what the engine would receive — every request, stream and worker file —
 * beside what is on screen. The gate is three files over one answer (`useEarlyPage`,
 * `api/seen.ts`, `quietQueries.ts`), so only the composition can show that nothing leaves.
 */

import { MutationObserver, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import App from "./App"
import { pageSeen, watchPageSeen } from "./api/seen"
import type { TrakListDto } from "./api/types"
import { makeCliUsage, makeHostGit, makeModels, makeOpeners, makeTrak } from "./fixtures"
import { useAnswered } from "./hooks/useEarlyPage"
import { setProjectStart } from "./projectStart.support"
import { POLL_MS, queryKeys } from "./queryCache"
import { holdQueriesUnseen } from "./quietQueries"
import { router } from "./routes"
import type * as Slots from "./slots"

vi.mock("./slots", async (real) => ({
  ...(await real<typeof Slots>()),
  useProjectStart: (await import("./projectStart.support")).useFakeProjectStart,
  useSignedInPerson: () => "ada",
}))

const HANDED: TrakListDto = {
  traks: [makeTrak({ id: "one", title: "Remembered row" })],
  archived: 0,
}
const LIVE: TrakListDto = { traks: [makeTrak({ id: "one", title: "Live row" })], archived: 0 }

const ANSWERS: Readonly<Record<string, unknown>> = {
  "/api/git": makeHostGit(),
  "/api/usage": { clis: [makeCliUsage()] },
  "/api/goals": { goals: [] },
  "/api/traks": LIVE,
  "/api/openers": makeOpeners(),
  "/api/health": { cwd: "/repo/harbor", version: "0.0.0" },
  "/api/agents": [],
  "/api/models": makeModels(),
  "/api/processes": { processes: [] },
}

/** Everything the engine would receive, in order: request paths, `stream` and `worker`. */
const asked: string[] = []
/** The paths whose answer waits for `release`, and the ones refused with a status. */
const waiting = new Map<string, (() => void)[]>()
const statuses = new Map<string, number>()

const answer = async (input: string): Promise<Response> => {
  const path = new URL(input).pathname
  asked.push(path)
  const queue = waiting.get(path)
  if (queue !== undefined) await new Promise<void>((resolve) => queue.push(resolve))
  const status = statuses.get(path)
  if (status !== undefined) return new Response(null, { status })
  if (path === "/api/session") return new Response(null, { status: 204 })
  return Response.json(ANSWERS[path])
}

class Source {
  readyState = 0
  constructor() {
    asked.push("stream")
  }
  addEventListener(): void {}
  close(): void {
    this.readyState = 2
  }
}

const pass = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

const holdAnswer = (path: string): void => {
  waiting.set(path, [])
}

const release = async (path: string): Promise<void> => {
  const queue = waiting.get(path) ?? []
  waiting.delete(path)
  for (const go of queue) go()
  await pass(10)
}

const stands = async (
  stand: Slots.ProjectStart["stand"],
  lists: Slots.HandedLists | undefined = { list: HANDED },
): Promise<void> => {
  act(() => setProjectStart({ stand, name: "harbor", lists }))
  await pass(10)
}

/** Whether the engine has answered with the list, as a control would ask. */
const Probe = () => <output>{useAnswered("list") ? "on" : "off"}</output>

const mount = async (): Promise<QueryClient> => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <App />
      <div data-probe>
        <Probe />
      </div>
    </QueryClientProvider>,
  )
  await pass(10)
  return client
}

const probe = (): string | null | undefined =>
  document.querySelector("[data-probe] output")?.textContent

const phoneWide = (): void => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.startsWith("(max-width"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

beforeEach(() => {
  // Before each mount, as `main.tsx` calls it: TanStack drops both listeners when a test's last
  // client unmounts, and takes them up again only after the next one's queries have asked.
  holdQueriesUnseen(pageSeen, watchPageSeen)
  vi.useFakeTimers()
  vi.stubGlobal("fetch", answer)
  vi.stubGlobal("EventSource", Source)
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      addEventListener: () => {},
      removeEventListener: () => {},
      startMessages: () => {},
      ready: new Promise(() => {}),
      register: () => {
        asked.push("worker")
        return Promise.resolve()
      },
    },
  })
})
afterEach(async () => {
  await act(() => router.navigate({ to: "/" }))
  cleanup()
  setProjectStart(undefined)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, "serviceWorker")
  window.localStorage.clear()
  waiting.clear()
  statuses.clear()
  asked.length = 0
})

describe("an ordinary page", () => {
  it.each([
    ["with no answer from the slot", undefined],
    // The order below is the one the client had before the slot existed.
    ["with an answer that has no lists", { stand: "starting", name: "harbor", lists: undefined }],
  ] as const)("sends its first requests as it always has, %s", async (_, start) => {
    setProjectStart(start)
    await mount()
    expect(asked).toEqual([
      "worker",
      "/api/session",
      "/api/openers",
      "/api/agents",
      "/api/models",
      "stream",
      "/api/traks",
      "/api/git",
      "/api/processes",
      "/api/usage",
      "/api/goals",
    ])
    expect(screen.getByText("Live row")).toBeInTheDocument()
    expect(screen.queryByText("Starting…")).toBeNull()
    expect(probe()).toBe("on")
  })

  it("stays ordinary when lists arrive after its first render", async () => {
    await mount()
    asked.length = 0
    await stands("starting")
    await pass(POLL_MS)
    expect(asked).toContain("/api/traks")
    expect(screen.queryByText("Starting…")).toBeNull()
  })
})

describe.each(["desk", "phone"] as const)("a page whose engine is starting, on a %s", (width) => {
  beforeEach(() => {
    if (width === "phone") phoneWide()
  })

  it("draws the handed rows and sends nothing, whatever asks", async () => {
    setProjectStart({ stand: "starting", name: "harbor", lists: { list: HANDED } })
    const client = await mount()
    expect(screen.getByText("Remembered row")).toBeInTheDocument()

    await pass(POLL_MS * 5)
    await act(() => client.invalidateQueries())
    window.dispatchEvent(new Event("offline"))
    window.dispatchEvent(new Event("online"))
    window.dispatchEvent(new Event("focus"))
    const mutationFn = vi.fn<() => Promise<void>>(() => Promise.resolve())
    void new MutationObserver(client, { mutationFn }).mutate()
    await stands("failed")
    await pass(POLL_MS * 5)

    expect(asked).toEqual([])
    expect(mutationFn).not.toHaveBeenCalled()
    expect(screen.getByText("Remembered row")).toBeInTheDocument()
  })

  it("says so in the bar, and stops once ready", async () => {
    setProjectStart({ stand: "starting", name: "harbor", lists: { list: HANDED } })
    await mount()
    const bar = within(screen.getByRole("banner"))
    expect(bar.getByRole("status")).toHaveTextContent("Starting…")
    await stands("failed")
    expect(bar.getByRole("status")).toHaveTextContent("Did not start")
    await stands("ready")
    expect(bar.queryByRole("status")).toBeNull()
    expect(bar.getByText("Starting…")).toHaveClass("animate-leave")
    await pass(200)
    expect(bar.queryByText("Starting…")).toBeNull()
  })
})

const starting = async (): Promise<QueryClient> => {
  setProjectStart({ stand: "starting", name: "harbor", lists: { list: HANDED } })
  return mount()
}

describe("the handover to the engine", () => {
  it("asks everything on ready, and keeps the handed rows until the list answers", async () => {
    await starting()
    const main = screen.getByRole("main")
    holdAnswer("/api/traks")
    await stands("ready")

    expect(asked).toEqual(
      expect.arrayContaining(["worker", "stream", "/api/session", "/api/traks", "/api/git"]),
    )
    expect(asked[0]).toBe("worker")
    expect(screen.getByText("Remembered row")).toBeInTheDocument()
    expect(probe()).toBe("off")

    await release("/api/traks")
    expect(screen.getByText("Live row")).toBeInTheDocument()
    expect(screen.queryByText("Remembered row")).toBeNull()
    expect(probe()).toBe("on")
    expect(screen.getByRole("main")).toBe(main)
  })

  it("never draws a handed list again, even once the live answer has left the cache", async () => {
    const client = await starting()
    await stands("ready")
    expect(screen.getByText("Live row")).toBeInTheDocument()
    holdAnswer("/api/traks")
    act(() => client.removeQueries({ queryKey: queryKeys.traks }))
    await act(() => router.navigate({ to: "/traks/new" }))
    await pass(POLL_MS)
    expect(screen.queryByText("Remembered row")).toBeNull()
  })

  it("keeps the rows under Retry, and the controls off, when the first read fails", async () => {
    await starting()
    statuses.set("/api/traks", 500)
    await stands("ready")
    expect(screen.getByText("Remembered row")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument()
    expect(probe()).toBe("off")
  })

  it("writes no handed list to the cache or to storage", async () => {
    const client = await starting()
    holdAnswer("/api/traks")
    await stands("ready")
    await pass(5_000)
    expect(client.getQueryData(queryKeys.traks)).toBeUndefined()
    expect(JSON.stringify(Object.entries(window.localStorage))).not.toContain("Remembered row")
    // The live list is saved, which shows that this page does save.
    await release("/api/traks")
    await pass(5_000)
    expect(JSON.stringify(Object.entries(window.localStorage))).toContain("Live row")
  })

  it("goes live from failed through starting, and no later answer holds it again", async () => {
    await starting()
    await stands("failed")
    await stands("starting")
    await stands("ready")
    expect(screen.getByText("Live row")).toBeInTheDocument()
    await pass(200)
    await stands("starting")
    asked.length = 0
    await pass(POLL_MS)
    expect(asked).toContain("/api/traks")
    expect(screen.queryByText("Starting…")).toBeNull()
  })

  it("asks at once where the first answer is ready, with the rows already drawn", async () => {
    holdAnswer("/api/traks")
    setProjectStart({ stand: "ready", name: "harbor", lists: { list: HANDED } })
    await mount()
    expect(asked).toContain("/api/traks")
    expect(screen.getByText("Remembered row")).toBeInTheDocument()
    expect(screen.queryByText("Starting…")).toBeNull()
  })

  it("draws the login where the engine refuses the session after ready", async () => {
    await starting()
    statuses.set("/api/session", 401)
    await stands("ready")
    expect(screen.getByLabelText("Passphrase")).toBeInTheDocument()
    expect(screen.queryByText("Remembered row")).toBeNull()
  })
})

it("leaves the desk's bar quiet while a trak is open over it", async () => {
  await starting()
  const bar = screen.getByRole("banner")
  expect(within(bar).getByRole("status")).toBeInTheDocument()
  await act(() => router.navigate({ to: "/traks/$id", params: { id: "one" } }))
  expect(within(bar).queryByRole("status")).toBeNull()
  expect(asked).toEqual([])
})
