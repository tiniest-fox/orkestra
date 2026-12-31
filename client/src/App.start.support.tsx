/**
 * The whole app over an engine whose answers a test holds back, for the tier-2 tests of a page
 * drawn before its engine answers. `asked` is everything that engine would have received.
 *
 * A test file still mocks `./slots` itself, since `vi.mock` is hoisted within one file.
 */

import type { ReactNode } from "react"
import {
  type DehydratedState,
  hydrate,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query"
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, vi } from "vitest"
import App from "./App"
import { pageSeen, watchPageSeen } from "./api/seen"
import type { TrakListDto } from "./api/types"
import { makeCliUsage, makeHostGit, makeModels, makeOpeners, makeTrak } from "./fixtures"
import { setPaletteOpen } from "./hooks/usePalette"
import { setProjectStart } from "./projectStart.support"
import { holdQueriesUnseen } from "./quietQueries"
import { router } from "./routes"
import type { HandedLists, ProjectStart } from "./slots"

export const HANDED: TrakListDto = {
  traks: [makeTrak({ id: "one", title: "Remembered row" })],
  archived: 0,
}
export const LIVE: TrakListDto = {
  traks: [makeTrak({ id: "one", title: "Live row" })],
  archived: 0,
}

/** What the engine answers by path. A test overrides one through `answers`. */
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

/** A test's own answers, over the ones above. */
export const answers = new Map<string, unknown>()

/** Everything the engine would receive, in order: request paths, `stream` and `worker`. */
export const asked: string[] = []
/** The paths whose answer waits for `release`, and the ones refused with a status. */
const waiting = new Map<string, (() => void)[]>()
export const statuses = new Map<string, number>()

/** The paths a press wrote to. */
export const wrote: string[] = []

const answer = async (input: string, init?: RequestInit): Promise<Response> => {
  // The served page's `<base>` is missing here, so under `/traks/…` a path resolves below it.
  const path = new URL(input).pathname.replace(/^.*(?=\/api\/)/, "")
  asked.push(path)
  if ((init?.method ?? "GET") !== "GET") wrote.push(path)
  const queue = waiting.get(path)
  if (queue !== undefined) await new Promise<void>((resolve) => queue.push(resolve))
  const status = statuses.get(path)
  if (status !== undefined) return new Response(null, { status })
  if (path === "/api/session") return new Response(null, { status: 204 })
  return Response.json(answers.get(path) ?? ANSWERS[path])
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

export const pass = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

export const holdAnswer = (path: string): void => {
  waiting.set(path, [])
}

export const release = async (path: string): Promise<void> => {
  const queue = waiting.get(path) ?? []
  waiting.delete(path)
  for (const go of queue) go()
  await pass(10)
}

export const stands = async (
  stand: ProjectStart["stand"],
  lists: HandedLists | undefined = { list: HANDED },
): Promise<void> => {
  act(() => setProjectStart({ stand, name: "harbor", lists }))
  await pass(10)
}

/** Mount the app, and `beside` it in the same client, which may start out `restored`. */
export const mount = async (
  beside?: ReactNode,
  restored?: DehydratedState,
): Promise<QueryClient> => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (restored !== undefined) hydrate(client, restored)
  render(
    <QueryClientProvider client={client}>
      <App />
      {beside}
    </QueryClientProvider>,
  )
  await pass(10)
  return client
}

export const phoneWide = (): void => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.startsWith("(max-width"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

/** Register the harness's own setup and teardown, once per test file. */
export const installStart = (): void => {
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
    act(() => setPaletteOpen(false))
    await act(() => router.navigate({ to: "/" }))
    cleanup()
    setProjectStart(undefined)
    vi.useRealTimers()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, "serviceWorker")
    window.localStorage.clear()
    waiting.clear()
    statuses.clear()
    answers.clear()
    asked.length = 0
    wrote.length = 0
  })
}
