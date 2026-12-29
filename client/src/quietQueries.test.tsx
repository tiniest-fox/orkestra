/**
 * Tier 2: the whole app while nobody can see it. The stream and the queries are held by two
 * different files (`api/stream.ts`, `quietQueries.ts`) over one answer (`api/seen.ts`), so
 * what is asserted is what the engine would receive: every request, and every `EventSource`.
 *
 * `holdQueriesUnseen` is called here as `main.tsx` calls it, since no test mounts the entry.
 */

import { MutationObserver, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import App from "./App"
import { pageSeen, watchPageSeen } from "./api/seen"
import { watchHost } from "./api/frame"
import { BUILD_POLL_MS } from "./features/new-build/useNewBuild"
import { makeCliUsage, makeHostGit, makeModels, makeOpeners } from "./fixtures"
import { POLL_MS } from "./queryCache"
import { holdQueriesUnseen } from "./quietQueries"

const ANSWERS: Readonly<Record<string, unknown>> = {
  "/api/git": makeHostGit(),
  "/api/usage": { clis: [makeCliUsage()] },
  "/api/goals": { goals: [] },
  "/api/traks": { traks: [], archived: 0 },
  "/api/openers": makeOpeners(),
  "/api/health": { cwd: "/repo/harbor", version: "0.0.0" },
  "/api/agents": [],
  "/api/models": makeModels(),
  "/api/processes": { processes: [] },
}

/** Every path asked for, in order, and what the engine answers it with when not its own. */
const asked: string[] = []
const statuses = new Map<string, number>()

const answer = (input: string): Promise<Response> => {
  const path = new URL(input).pathname
  asked.push(path)
  const status = statuses.get(path)
  if (status !== undefined) return Promise.resolve(new Response(null, { status }))
  if (path === "/api/session") return Promise.resolve(new Response(null, { status: 204 }))
  return Promise.resolve(Response.json(ANSWERS[path]))
}

/** An `EventSource` the test connects and refuses. */
class Source {
  static readonly all: Source[] = []
  readyState = 0
  readonly listeners = new Map<string, () => void>()
  constructor() {
    Source.all.push(this)
  }
  addEventListener(name: string, listener: () => void): void {
    this.listeners.set(name, listener)
  }
  close(): void {
    this.readyState = 2
  }
  connect(): void {
    this.readyState = 1
    this.listeners.get("open")?.()
  }
  /** What a browser does with a 401 or a 503: an error, and closed for good. */
  refuse(): void {
    this.readyState = 2
    this.listeners.get("error")?.()
  }
}

const latest = (): Source => {
  const source = Source.all.at(-1)
  if (source === undefined) throw new Error("no stream was opened")
  return source
}

const pass = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

let visibility: DocumentVisibilityState = "visible"

/** The two ways a page is hidden, each as the browser or the host's page says it. */
const WAYS = {
  "a hidden document": (seen: boolean) => {
    visibility = seen ? "visible" : "hidden"
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
  },
  "a frame its host has hidden": (seen: boolean) => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "orkestra:shown", shown: seen },
        origin: window.location.origin,
        source: window,
      }),
    )
  },
}

const show = (way: keyof typeof WAYS, seen: boolean): Promise<void> =>
  act(async () => {
    WAYS[way](seen)
    await vi.advanceTimersByTimeAsync(0)
  })

const mount = async (): Promise<QueryClient> => {
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  )
  await pass(1_000)
  expect(asked).toContain("/api/traks")
  return client
}

beforeAll(() => {
  holdQueriesUnseen(pageSeen, watchPageSeen)
})
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("fetch", answer)
  vi.stubGlobal("EventSource", Source)
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility)
})
afterEach(async () => {
  // Shown again before the next case: `frameShown` and TanStack's managers outlive a render.
  const stop = watchHost({
    onSearch: () => {},
    onHeader: () => {},
    onShown: () => {},
    onDrawer: () => {},
  })
  await show("a hidden document", true)
  await show("a frame its host has hidden", true)
  stop()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  asked.length = 0
  statuses.clear()
  Source.all.length = 0
})

describe.each(["a hidden document", "a frame its host has hidden"] as const)("%s", (way) => {
  it("closes the stream and sends nothing, whatever asks", async () => {
    const client = await mount()
    latest().connect()
    await pass(1_000)
    await show(way, false)
    expect(latest().readyState).toBe(2)
    asked.length = 0
    const opened = Source.all.length

    await pass(BUILD_POLL_MS + POLL_MS * 3)
    await act(() => client.invalidateQueries())
    window.dispatchEvent(new Event("offline"))
    window.dispatchEvent(new Event("online"))
    window.dispatchEvent(new Event("focus"))
    await pass(POLL_MS * 3)

    expect(asked).toEqual([])
    expect(Source.all).toHaveLength(opened)
  })

  it("stops the retries of a read that was failing", async () => {
    statuses.set("/api/git", 503)
    await mount()
    await show(way, false)
    asked.length = 0
    await pass(POLL_MS * 5)
    expect(asked).toEqual([])
  })

  it("re-reads and opens the stream when it is seen again, and polls from then on", async () => {
    await mount()
    latest().connect()
    await show(way, false)
    await pass(POLL_MS * 3)
    asked.length = 0
    const opened = Source.all.length

    await show(way, true)
    expect(asked).toContain("/api/traks")
    expect(asked).toContain("/api/git")
    expect(Source.all).toHaveLength(opened + 1)

    // Read once more on connecting: a frame sent before it reached nobody.
    asked.length = 0
    latest().connect()
    await pass(0)
    expect(asked).toContain("/api/traks")
    asked.length = 0
    await pass(POLL_MS)
    expect(asked).toContain("/api/traks")
  })

  it("comes back after a 503, and re-reads once the stream opens", async () => {
    await mount()
    latest().connect()
    await show(way, false)
    await show(way, true)
    latest().refuse()
    const opened = Source.all.length
    await pass(1_000)
    expect(Source.all).toHaveLength(opened + 1)
    asked.length = 0
    latest().connect()
    await pass(0)
    expect(asked).toContain("/api/traks")
  })
})

describe("a refused stream", () => {
  it("is tried again after a wait that doubles from 1 to 30 seconds, and starts over once open", async () => {
    await mount()
    // Recursive rather than a loop: each wait begins where the last one ended.
    const refuseEach = async ([wait, ...rest]: readonly number[]): Promise<void> => {
      if (wait === undefined) return
      const before = Source.all.length
      latest().refuse()
      await pass(wait * 1_000 - 1)
      expect(Source.all).toHaveLength(before)
      await pass(1)
      expect(Source.all).toHaveLength(before + 1)
      await refuseEach(rest)
    }
    await refuseEach([1, 2, 4, 8, 16, 30, 30])
    latest().connect()
    const opened = Source.all.length
    latest().refuse()
    await pass(1_000)
    expect(Source.all).toHaveLength(opened + 1)
  })

  it("is not tried again while the page is hidden", async () => {
    await mount()
    latest().refuse()
    const opened = Source.all.length
    await show("a hidden document", false)
    asked.length = 0
    await pass(60_000)
    expect(Source.all).toHaveLength(opened)
    expect(asked).toEqual([])
  })

  it("stays closed where the session is refused, and the login is drawn", async () => {
    await mount()
    statuses.set("/api/session", 401)
    latest().refuse()
    const opened = Source.all.length
    await pass(60_000)
    expect(Source.all).toHaveLength(opened)
    expect(screen.getByLabelText("Passphrase")).toBeInTheDocument()
  })
})

describe("a request already sent when the page is hidden", () => {
  it("is left to finish", async () => {
    const client = await mount()
    let land: ((value: string) => void) | undefined
    const press = new MutationObserver(client, {
      mutationFn: () =>
        new Promise<string>((resolve) => {
          land = resolve
        }),
      onSuccess: () => client.invalidateQueries(),
    })
    const pressed = press.mutate()
    await pass(0)
    await show("a hidden document", false)
    asked.length = 0
    land?.("done")
    await pass(0)
    await expect(pressed).resolves.toBe("done")
    expect(asked).toEqual([])
  })
})
