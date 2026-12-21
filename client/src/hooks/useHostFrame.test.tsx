/**
 * Tier 2: a frame's share of the back stack when a host's page shows its drawer alone. The
 * frame is mounted straight at a trak, as a host's page mounts a project it has not shown
 * before, under the back-stack rule the app's router has (`backStack.ts`). happy-dom's
 * `window.parent` is the window itself, so the page's word is a message from this window.
 */

import { afterEach, describe, expect, it } from "vitest"
import { act, cleanup, render, waitFor } from "@testing-library/react"
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import type { ReactNode } from "react"
import { frameShown } from "../api/frame"
import { withBackStack } from "../backStack"
import { useHostFrame } from "./useHostFrame"

const Probe = (): ReactNode => {
  useHostFrame()
  return <Outlet />
}

/** The app's two screens that matter here — the list and a trak — under the frame hook. */
const mountAt = (path: string) => {
  const root = createRootRoute({ component: Probe })
  const shell = createRoute({ getParentRoute: () => root, id: "shell" })
  const router = createRouter({
    routeTree: root.addChildren([
      shell.addChildren([
        createRoute({ getParentRoute: () => shell, path: "/", component: () => null }),
        createRoute({ getParentRoute: () => shell, path: "/traks/$id", component: () => null }),
      ]),
    ]),
    history: withBackStack(createMemoryHistory({ initialEntries: [path] }), "/", frameShown),
  })
  render(<RouterProvider router={router} />)
  return router
}

/** The host's page saying whether it shows this frame's drawer alone, and which trak. */
const drawer = (only: boolean, trak?: string): void => {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "orkestra:drawer", only, ...(trak === undefined ? {} : { trak }) },
        origin: window.location.origin,
        source: window.parent,
      }),
    )
  })
}

afterEach(() => {
  drawer(false)
  cleanup()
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
