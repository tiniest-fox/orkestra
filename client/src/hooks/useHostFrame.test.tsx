/**
 * Tier 2: a frame whose drawer a host's page shows alone — its share of the back stack, and
 * what it opens and reports. The frame is mounted straight at a trak or a goal, as a host's page mounts a project it has not shown
 * before, under the back-stack rule the app's router has (`backStack.ts`). happy-dom's
 * `window.parent` is the window itself, so the page's word is a message from this window,
 * `framed` is answered for it, and what the frame tells the page is caught on `postMessage`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import type { ReactNode } from "react"
import type * as Frame from "../api/frame"
import { frameShown } from "../api/frame"
import { withBackStack } from "../backStack"
import { queryKeys } from "../queryCache"
import { useHostFrame } from "./useHostFrame"

vi.mock("../api/frame", async (real) => ({
  ...(await real<typeof Frame>()),
  framed: () => true,
}))

const Probe = (): ReactNode => {
  useHostFrame()
  return <Outlet />
}

/** The app's two screens that matter here — the list, a trak and a goal — under the frame hook. */
const mountAt = (path: string, client = new QueryClient()) => {
  const root = createRootRoute({ component: Probe })
  const shell = createRoute({ getParentRoute: () => root, id: "shell" })
  const router = createRouter({
    routeTree: root.addChildren([
      shell.addChildren([
        createRoute({ getParentRoute: () => shell, path: "/", component: () => null }),
        createRoute({ getParentRoute: () => shell, path: "/traks/$id", component: () => null }),
        createRoute({ getParentRoute: () => shell, path: "/goals/$id", component: () => null }),
      ]),
    ]),
    history: withBackStack(createMemoryHistory({ initialEntries: [path] }), "/", frameShown),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

/** The host's page saying whether it shows this frame's drawer alone, and what it names. */
const say = (
  only: boolean,
  named: { readonly trak?: string; readonly goal?: string } = {},
): void => {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "orkestra:drawer", only, ...named },
        origin: window.location.origin,
        source: window.parent,
      }),
    )
  })
}

const drawer = (only: boolean, trak?: string): void => say(only, trak === undefined ? {} : { trak })

/** Every message the frame posted to the host's page. */
const posted: unknown[] = []

const field = (message: unknown, key: string): unknown =>
  typeof message === "object" && message !== null ? Reflect.get(message, key) : undefined

/** Each report of the drawer, in order: `trak <id>`, `goal <id>`, or `closed`. */
const reports = (): readonly string[] =>
  posted
    .filter((message) => field(message, "type") === "orkestra:open")
    .map((message) => {
      const trak = field(message, "trak")
      const goal = field(message, "goal")
      if (typeof trak === "string") return `trak ${trak}`
      return typeof goal === "string" ? `goal ${goal}` : "closed"
    })

beforeEach(() => {
  posted.length = 0
  vi.spyOn(window, "postMessage").mockImplementation((message: unknown) => {
    posted.push(message)
  })
})
afterEach(() => {
  drawer(false)
  cleanup()
  vi.restoreAllMocks()
})

describe("a frame whose drawer a host's page shows alone", () => {
  it("takes a marked entry over its list when it mounted at the trak, so Back closes the drawer", async () => {
    const router = mountAt("/traks/t-1")
    await waitFor(() => expect(router.state.location.pathname).toBe("/traks/t-1"))
    expect(router.history.location.state.overList).not.toBe(true)

    drawer(true, "t-1")

    await waitFor(() => expect(router.history.location.state.overList).toBe(true))
    expect(router.history.location.pathname).toBe("/traks/t-1")

    act(() => {
      router.history.back()
    })
    await waitFor(() => expect(router.history.location.pathname).toBe("/"))
  })

  it("holds the one entry it pushed opening the trak from its list", async () => {
    const router = mountAt("/")
    await waitFor(() => expect(router.state.location.pathname).toBe("/"))

    drawer(true, "t-1")

    await waitFor(() => expect(router.history.location.pathname).toBe("/traks/t-1"))
    expect(router.history.location.state.overList).toBe(true)
    act(() => {
      router.history.back()
    })
    await waitFor(() => expect(router.history.location.pathname).toBe("/"))
  })

  it("takes no entry where it has not been asked to show the drawer alone", async () => {
    const router = mountAt("/traks/t-1")
    await waitFor(() => expect(router.state.location.pathname).toBe("/traks/t-1"))

    drawer(false)

    expect(router.history.location.state.overList).not.toBe(true)
    expect(router.history.length).toBe(1)
  })
})

describe("a goal in a drawer a host's page shows alone", () => {
  it("opens the goal the page names, reports it, and closes on Back", async () => {
    const router = mountAt("/")
    await waitFor(() => expect(reports()).toEqual(["closed"]))

    say(true, { goal: "g-1" })

    await waitFor(() => expect(reports()).toEqual(["closed", "goal g-1"]))
    expect(router.history.location.pathname).toBe("/goals/g-1")
    expect(router.history.location.state.overList).toBe(true)

    act(() => {
      router.history.back()
    })
    await waitFor(() => expect(reports()).toEqual(["closed", "goal g-1", "closed"]))
    expect(router.history.location.pathname).toBe("/")
  })

  it("takes an entry over its list when it mounted at the goal, and never reports it closed", async () => {
    const router = mountAt("/goals/g-1")
    await waitFor(() => expect(reports()).toEqual(["goal g-1"]))

    say(true, { goal: "g-1" })

    await waitFor(() => expect(router.history.location.state.overList).toBe(true))
    await waitFor(() => expect(router.state.status).toBe("idle"))
    expect(router.history.location.pathname).toBe("/goals/g-1")
    expect(reports()).toEqual(["goal g-1"])

    act(() => {
      router.history.back()
    })
    await waitFor(() => expect(reports()).toEqual(["goal g-1", "closed"]))
  })

  it("stays closed when the page repeats the goal's name", async () => {
    const router = mountAt("/")
    await waitFor(() => expect(reports()).toEqual(["closed"]))
    say(true, { goal: "g-1" })
    await waitFor(() => expect(reports().at(-1)).toBe("goal g-1"))
    act(() => {
      router.history.back()
    })
    await waitFor(() => expect(reports().at(-1)).toBe("closed"))

    say(true, { goal: "g-1" })
    await act(() => router.load())

    expect(router.history.location.pathname).toBe("/")
    expect(reports().at(-1)).toBe("closed")
  })

  it("opens a goal named after a trak of the same id, and the reverse, with no close between", async () => {
    const router = mountAt("/")
    await waitFor(() => expect(reports()).toEqual(["closed"]))
    say(true, { trak: "x" })
    await waitFor(() => expect(reports().at(-1)).toBe("trak x"))
    say(true, { goal: "x" })
    await waitFor(() => expect(reports().at(-1)).toBe("goal x"))
    say(true, { trak: "x" })
    await waitFor(() => expect(reports().at(-1)).toBe("trak x"))

    expect(reports()).toEqual(["closed", "trak x", "goal x", "trak x"])
    expect(router.history.location.pathname).toBe("/traks/x")
  })

  it("reports a link followed to the goal's trak and back, with no close between", async () => {
    const router = mountAt("/goals/g-1")
    await waitFor(() => expect(reports()).toEqual(["goal g-1"]))
    say(true, { goal: "g-1" })
    await waitFor(() => expect(router.history.location.state.overList).toBe(true))

    await act(() => router.navigate({ to: "/traks/$id", params: { id: "t-1" } }))
    // The host follows the report by naming what the drawer now holds.
    say(true, { trak: "t-1" })
    await act(() => router.navigate({ to: "/goals/$id", params: { id: "g-1" } }))
    say(true, { goal: "g-1" })

    await waitFor(() => expect(reports()).toEqual(["goal g-1", "trak t-1", "goal g-1"]))
  })

  it("hands j to the page as a step", async () => {
    mountAt("/goals/g-1")
    await waitFor(() => expect(reports()).toEqual(["goal g-1"]))
    say(true, { goal: "g-1" })

    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true }))

    expect(posted).toContainEqual({ type: "orkestra:step", base: "/", step: "next" })
  })
})

/** What each report of the screen said of having drawn it. */
const drawnReports = (): readonly unknown[] =>
  posted
    .filter((message) => field(message, "type") === "orkestra:screen")
    .map((message) => field(message, "drawn"))

const refused = (): Promise<never> => Promise.reject(new Error("no"))

/** An answer landing in the cache, as a screen's own query would put it there. */
const answer = (client: QueryClient, key: readonly unknown[], data: unknown): Promise<void> =>
  act(async () => {
    client.setQueryData(key, data)
    await new Promise((done) => setTimeout(done, 0))
  })

describe("a frame's word that it has drawn", () => {
  it("waits for the list and the goals over it, and says it once", async () => {
    const client = new QueryClient()
    mountAt("/", client)
    await waitFor(() => expect(drawnReports()).toEqual([false]))
    await answer(client, queryKeys.session, true)
    await answer(client, queryKeys.traks, { traks: [], archived: 0 })
    expect(drawnReports()).toEqual([false])
    await answer(client, queryKeys.goals, { goals: [] })
    expect(drawnReports()).toEqual([false, true])
    await answer(client, queryKeys.traks, { traks: [], archived: 1 })
    expect(drawnReports()).toEqual([false, true])
  })

  it.each([
    ["trak", "/traks/t-1", queryKeys.trak("t-1")],
    ["goal", "/goals/g-1", queryKeys.goal("g-1")],
  ])("waits for the %s it was opened at, not for the list", async (_, path, key) => {
    const client = new QueryClient()
    mountAt(path, client)
    await answer(client, queryKeys.session, true)
    await answer(client, queryKeys.traks, { traks: [], archived: 0 })
    await answer(client, queryKeys.goals, { goals: [] })
    await waitFor(() => expect(drawnReports()).toEqual([false]))
    await answer(client, key, {})
    expect(drawnReports()).toEqual([false, true])
  })

  it("counts a login, and a list that could not be read", async () => {
    const locked = new QueryClient()
    mountAt("/", locked)
    await answer(locked, queryKeys.session, false)
    await waitFor(() => expect(drawnReports().at(-1)).toBe(true))
    cleanup()
    posted.length = 0

    const failing = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    mountAt("/", failing)
    await answer(failing, queryKeys.session, true)
    await act(() =>
      Promise.all(
        [queryKeys.traks, queryKeys.goals].map((queryKey) =>
          failing.prefetchQuery({ queryKey, queryFn: refused }),
        ),
      ),
    )
    await waitFor(() => expect(drawnReports().at(-1)).toBe(true))
  })
})
