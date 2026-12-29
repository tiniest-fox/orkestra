/**
 * Tier 2: the real page on a host's list with the `useHostRail` slot answering a `drawer` —
 * one project's drawer shown alone over the pane, while no project is selected. The
 * rail's state arrives over a fake bridge with `host` set, as `EmptyWindow.test.tsx` has it.
 *
 * The frame is a stand-in window that reports itself to the page as a project's client
 * would, and whatever the page tells it is caught. What a frame loads is tier 3's.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { LauncherBridge } from "@orkestra/shared/launcher"
import type { RailBridge, RailProjectDto, RailStateDto } from "@orkestra/shared/rail"
import type * as Slots from "../../slots"
import type { HostDrawer, HostRail } from "../../slots"
import RailPage from "./RailPage"

/* The host's drawer where a test fills it; read at render. */
const slot = vi.hoisted((): { drawer: HostRail["drawer"] } => ({ drawer: undefined }))
vi.mock("../../slots", async (real) => {
  const slots = await real<typeof Slots>()
  return {
    ...slots,
    useHostRail: (args: Slots.HostRailArgs): HostRail => ({
      ...slots.useHostRail(args),
      drawer: slot.drawer,
    }),
  }
})

const ORKESTRA: RailProjectDto = {
  path: "/Users/k/Repos/orkestra",
  name: "orkestra",
  short: "~/Repos/orkestra",
  engine: "started",
  href: "/p/orkestra/",
}

/**
 * The host's list, nothing selected. `push` hands the page the list with a second project
 * on it: a change, so the page draws again — an equal state is shared and draws nothing.
 */
const fakeHost = (): { readonly push: () => void } => {
  const state: RailStateDto = { projects: [ORKESTRA], host: true }
  const listeners = new Set<(state: unknown) => void>()
  window.orkestraRail = {
    state: () => Promise.resolve(state),
    onState: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    select: () => undefined,
    retry: () => undefined,
    remove: () => undefined,
    menu: () => undefined,
    place: () => undefined,
  } satisfies RailBridge
  window.orkestra = {
    recents: () => Promise.resolve([]),
    onRecents: () => () => {},
    open: () => Promise.resolve(),
    pick: () => Promise.resolve(),
  } satisfies LauncherBridge
  const next: RailStateDto = {
    ...state,
    projects: [ORKESTRA, { ...ORKESTRA, path: "/Users/k/Repos/harbor", name: "harbor" }],
  }
  return { push: () => listeners.forEach((listener) => listener(next)) }
}

/** A frame's window as the page reads it, catching every message the page tells it. */
const fakeFrame = (): { readonly view: Window; readonly told: unknown[] } => {
  const told: unknown[] = []
  const frame = {
    location: {},
    postMessage: (message: unknown): void => {
      told.push(message)
    },
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the page reads a frame's window only through these two members
  return { view: frame as unknown as Window, told }
}

/** Raise a message from the frame on the page, as a browser does. */
const report = (view: Window, data: unknown): void => {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", { data, origin: window.location.origin, source: view }),
    )
  })
}

const drawer = (over: Partial<HostDrawer> = {}): HostDrawer => ({
  path: ORKESTRA.path,
  trak: "t-1",
  strip: <nav aria-label="Inbox steps">Step</nav>,
  onDrawerOpen: vi.fn<HostDrawer["onDrawerOpen"]>(),
  onDrawerStep: vi.fn<HostDrawer["onDrawerStep"]>(),
  ...over,
})

const mount = (): ReturnType<typeof render> =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RailPage />
    </QueryClientProvider>,
  )

/** The project's frame, once it mounts — by its title, which its tile shares as a tooltip. */
const findFrame = (): Promise<HTMLElement> =>
  waitFor(() => {
    const frame = document.querySelector<HTMLElement>('iframe[title="orkestra"]')
    if (frame === null) throw new Error("no frame yet")
    return frame
  })

/** The box a project's frame sits in — the element `ProjectFrames` positions. */
const boxOf = (frame: HTMLElement): HTMLElement => {
  const box = frame.parentElement?.parentElement
  if (box === null || box === undefined) throw new Error("the frame has no box")
  return box
}

beforeEach(() => {
  window.history.replaceState(null, "", "/")
})
afterEach(() => {
  cleanup()
  delete window.orkestraRail
  delete window.orkestra
  slot.drawer = undefined
})

describe("RailPage, with a host's drawer and no project selected", () => {
  it("places the project's frame at its trak in the drawer's box, under the strip, beside the pane", async () => {
    slot.drawer = drawer()
    fakeHost()
    mount()

    const frame = await findFrame()
    expect(frame).toHaveAttribute("src", "/p/orkestra/traks/t-1")
    const box = boxOf(frame)
    expect(box).not.toHaveAttribute("hidden")
    expect(box.classList).toContain("right-0")
    expect(box.classList).toContain("w-drawer")
    // The strip is drawn in the box, above the frame.
    const strip = screen.getByRole("navigation", { name: "Inbox steps" })
    expect(box.firstElementChild?.contains(strip)).toBe(true)
    expect(box.lastElementChild?.contains(frame)).toBe(true)
    // The pane is still drawn beside it.
    expect(screen.getByRole("main")).toBeInTheDocument()
  })

  it("tells the frame it is shown and to draw its drawer alone, and hands its reports to the host", async () => {
    const placed = drawer()
    slot.drawer = placed
    fakeHost()
    mount()
    const frame = await findFrame()
    const { view, told } = fakeFrame()

    report(view, { type: "orkestra:screen", base: "/p/orkestra/", held: false })
    expect(told).toContainEqual({ type: "orkestra:shown", shown: true })
    expect(told).toContainEqual({ type: "orkestra:drawer", only: true, trak: "t-1" })

    report(view, { type: "orkestra:open", base: "/p/orkestra/", trak: "t-1", wide: true })
    expect(placed.onDrawerOpen).toHaveBeenCalledWith(ORKESTRA.path, "t-1", true, undefined)
    expect(boxOf(frame).classList).toContain("w-drawer-wide")

    report(view, { type: "orkestra:step", base: "/p/orkestra/", step: "next" })
    expect(placed.onDrawerStep).toHaveBeenCalledWith(ORKESTRA.path, "next")
  })

  it("mounts the project's frame at a goal, its id encoded", async () => {
    slot.drawer = drawer({ trak: undefined, goal: "g/1" })
    fakeHost()
    mount()

    expect(await findFrame()).toHaveAttribute("src", "/p/orkestra/goals/g%2F1")
  })

  it("names the goal to the frame, and hands the host a goal, its trak and the close", async () => {
    const placed = drawer({ trak: undefined, goal: "g-1" })
    slot.drawer = placed
    fakeHost()
    mount()
    await findFrame()
    const { view, told } = fakeFrame()
    report(view, { type: "orkestra:screen", base: "/p/orkestra/", held: false })
    expect(told).toContainEqual({ type: "orkestra:drawer", only: true, goal: "g-1" })

    report(view, { type: "orkestra:open", base: "/p/orkestra/", goal: "g-1", wide: false })
    report(view, { type: "orkestra:open", base: "/p/orkestra/", trak: "t-1", wide: true })
    // What a client that sends no goal field says of a closed drawer.
    report(view, { type: "orkestra:open", base: "/p/orkestra/", wide: false })
    expect(vi.mocked(placed.onDrawerOpen).mock.calls).toEqual([
      [ORKESTRA.path, undefined, false, "g-1"],
      [ORKESTRA.path, "t-1", true, undefined],
      [ORKESTRA.path, undefined, false, undefined],
    ])

    report(view, { type: "orkestra:step", base: "/p/orkestra/", step: "previous" })
    expect(placed.onDrawerStep).toHaveBeenCalledWith(ORKESTRA.path, "previous")
  })

  it("names a goal after a trak without loading the frame again", async () => {
    slot.drawer = drawer()
    const { push } = fakeHost()
    mount()
    const frame = await findFrame()
    const { view, told } = fakeFrame()
    report(view, { type: "orkestra:screen", base: "/p/orkestra/", held: false })

    slot.drawer = drawer({ trak: undefined, goal: "g-1" })
    push()

    await waitFor(() =>
      expect(told.at(-1)).toEqual({ type: "orkestra:drawer", only: true, goal: "g-1" }),
    )
    expect(await findFrame()).toBe(frame)
    expect(frame).toHaveAttribute("src", "/p/orkestra/traks/t-1")
  })

  it("tells the frame to stop drawing its drawer alone once the placement ends", async () => {
    slot.drawer = drawer()
    const { push } = fakeHost()
    mount()
    const frame = await findFrame()
    const { view, told } = fakeFrame()
    report(view, { type: "orkestra:screen", base: "/p/orkestra/", held: false })

    slot.drawer = undefined
    push()

    await waitFor(() => expect(told.at(-1)).toEqual({ type: "orkestra:drawer", only: false }))
    expect(boxOf(frame)).toHaveAttribute("hidden")
  })
})

describe("RailPage, with no host's drawer", () => {
  it("mounts no frame and draws the pane as it always has", async () => {
    fakeHost()
    mount()

    expect(await screen.findByRole("main")).toBeInTheDocument()
    expect(document.querySelector("iframe")).toBeNull()
    expect(screen.queryByRole("navigation", { name: "Inbox steps" })).toBeNull()
  })
})
