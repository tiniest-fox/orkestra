/**
 * Tier 2: a project the host marks `remembered`, whose own page the rail frames before its
 * engine answers — when the frame mounts, that it stays one element, what replaces it, and
 * what the phone's header says meanwhile. The rail arrives over a fake bridge with `host` set
 * and each frame is a stand-in window. What the frame itself draws is `App.start*.test.tsx`'s,
 * and the two together `e2e/start.ts`'s.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { RailBridge, RailProjectDto, RailStateDto } from "@orkestra/shared/rail"
import type * as Slots from "../../slots"
import type { HostRail } from "../../slots"
import RailPage from "./RailPage"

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

const project = (
  engine: RailProjectDto["engine"],
  over: Partial<RailProjectDto> = {},
): RailProjectDto => ({
  path: "/srv/harbor",
  name: "harbor",
  short: "harbor",
  engine,
  href: "/p/harbor/",
  remembered: true,
  ...over,
})
const QUAY: RailProjectDto = {
  path: "/srv/quay",
  name: "quay",
  short: "quay",
  engine: "started",
  href: "/p/quay/",
}
const FAILED = project("failed", { failure: { reason: "It exited." } })

/** The host's list, with `selected` open. */
const rail = (first: RailProjectDto, selected: string = first.path): RailStateDto => ({
  projects: [first, QUAY],
  host: true,
  selected,
})
const unselected = (first: RailProjectDto): RailStateDto => ({
  projects: [first, QUAY],
  host: true,
})

const listeners = new Set<(state: unknown) => void>()
const push = (state: RailStateDto): Promise<void> =>
  act(async () => {
    listeners.forEach((listener) => listener(state))
    await new Promise((done) => setTimeout(done, 0))
  })

const mount = async (state: RailStateDto): Promise<void> => {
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
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RailPage />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(document.querySelector('[aria-label^="harbor"]')).not.toBeNull())
}

const frame = (name = "harbor"): HTMLElement | null =>
  document.querySelector<HTMLElement>(`iframe[title="${name}"]`)
const band = (): HTMLElement | null =>
  screen.queryAllByRole("status").find((node) => node.textContent.startsWith("Starting harbor")) ??
  null

const header = () => within(screen.getByRole("banner", { name: "Projects" }))

/** A project's client reporting itself, and every message the page then tells it. */
const report = (name: string, held = false): unknown[] => {
  const told: unknown[] = []
  const view = { location: {}, postMessage: (message: unknown) => told.push(message) }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the page reads a frame's window only through these two members
  const source = view as unknown as Window
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "orkestra:screen", base: `/p/${name}/`, held, drawn: true },
        origin: window.location.origin,
        source,
      }),
    )
  })
  return told
}

beforeEach(() => {
  window.history.replaceState(null, "", "/")
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  listeners.clear()
  slot.drawer = undefined
  delete window.orkestraRail
})

describe("a remembered project's frame", () => {
  it("mounts at the list while asleep, and is one element through every state", async () => {
    await mount(rail(project("asleep")))
    const first = frame()
    expect(first).toHaveAttribute("src", "/p/harbor/")
    const reaches = async (next: RailProjectDto): Promise<void> => {
      await push(rail(next))
      expect(frame()).toBe(first)
      expect(first).toBeVisible()
      expect(first).not.toHaveAttribute("inert")
      expect(band()).toBeNull()
      expect(screen.queryByRole("alert")).toBeNull()
    }
    await reaches(project("starting"))
    await reaches(FAILED)
    await reaches(project("starting"))
    await reaches(project("started"))
  })

  it.each([project("starting"), FAILED])(
    "mounts where it is first selected $engine",
    async (at) => {
      await mount(rail(at, QUAY.path))
      expect(frame()).toBeNull()
      await push(rail(at))
      expect(frame()).not.toBeNull()
      expect(band()).toBeNull()
      expect(screen.queryByRole("alert")).toBeNull()
    },
  )

  it("is kept while another project is selected, and started under it", async () => {
    await mount(rail(project("starting")))
    const first = frame()
    await push(rail(project("starting"), QUAY.path))
    await push(rail(project("started"), QUAY.path))
    expect(frame()).toBe(first)
    await push(rail(project("started")))
    expect(frame()).toBe(first)
  })

  it.each(["asleep", "starting", "failed"] as const)(
    "gives way to a new one at once when its engine is %s after it was live",
    async (engine) => {
      await mount(rail(project("starting")))
      await push(rail(project("started")))
      const live = frame()
      await push(rail(project(engine)))
      const next = frame()
      expect(next).not.toBeNull()
      expect(next).not.toBe(live)
      expect(live).not.toBeInTheDocument()
      expect(band()).toBeNull()
      // And that one is kept into the next start.
      await push(rail(project("started")))
      expect(frame()).toBe(next)
    },
  )

  it("is dropped when a live one stops unselected, until it is next shown", async () => {
    await mount(rail(project("started")))
    await push(rail(project("started"), QUAY.path))
    await push(rail(project("asleep"), QUAY.path))
    expect(frame()).toBeNull()
    await push(rail(project("asleep")))
    expect(frame()).not.toBeNull()
  })

  it("forgets what the live frame it replaced reported", async () => {
    await mount(rail(project("started"), QUAY.path))
    const quay = report("quay")
    await push(rail(project("started")))
    report("harbor", true)
    await push(rail(project("asleep")))
    // The dead frame held a back entry, which would keep the next one from being shown.
    await push(rail(project("asleep"), QUAY.path))
    expect(quay.at(-1)).toEqual({ type: "orkestra:shown", shown: true })
  })
})

describe("what the mark changes nothing for", () => {
  it("a project without it", async () => {
    await mount(rail(project("starting", { remembered: false })))
    expect(frame()).toBeNull()
    expect(band()).not.toBeNull()
    await push(rail({ ...FAILED, remembered: false }))
    expect(screen.getByRole("alert")).toHaveTextContent("harbor did not start")
  })

  it("a clone, and a project with no .orkestra/", async () => {
    await mount(rail(project("starting", { progress: 40 })))
    expect(screen.getByRole("heading", { name: "Cloning harbor" })).toBeInTheDocument()
    expect(frame()).toBeNull()
    await push(rail(project("refused", { noOrkestra: { added: false } })))
    expect(frame()).toBeNull()
  })

  it("the host's drawer, over no frame or over one mounted early", async () => {
    slot.drawer = {
      path: "/srv/harbor",
      trak: "t-1",
      strip: <nav aria-label="Inbox steps">Step</nav>,
      onDrawerOpen: vi.fn<() => void>(),
      onDrawerStep: vi.fn<() => void>(),
    }
    await mount(unselected(project("starting")))
    expect(frame()).toBeNull()
    expect(band()).not.toBeNull()

    await push(rail(project("starting")))
    const early = frame()
    expect(early).toBeVisible()
    expect(band()).toBeNull()

    await push(unselected(project("starting")))
    expect(frame()).toBe(early)
    expect(early).toHaveAttribute("inert")
    expect(band()).not.toBeNull()

    await push(unselected(FAILED))
    expect(screen.getByRole("alert")).toHaveTextContent("harbor did not start")
    expect(frame()).toBe(early)
    expect(early).not.toBeVisible()
    expect(band()).toBeNull()
  })
})

describe("the phone's header over a remembered project", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.startsWith("(max-width"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
  })

  it("says where the start stands, and fades once it is started", async () => {
    await mount(rail(project("asleep")))
    expect(header().getByRole("status")).toHaveTextContent("Starting…")
    // What the frame reads at its first paint, to draw no header of its own.
    expect(frame()).toHaveAttribute("name", "orkestra-under-header")
    await push(rail(FAILED))
    expect(header().getByRole("status")).toHaveTextContent("Did not start")
    await push(rail(project("started")))
    expect(header().getByText("Starting…")).toHaveClass("animate-leave")
    await waitFor(() => expect(header().queryByText("Starting…")).toBeNull())
  })

  it("fades nothing over a project that was already started", async () => {
    await mount(rail(project("starting")))
    await push(rail(project("starting"), QUAY.path))
    expect(header().queryByText("Starting…")).toBeNull()
  })

  it("says nothing of a project the waiting screen covers", async () => {
    await mount(rail(project("starting", { remembered: false })))
    expect(header().queryByRole("status")).toBeNull()
  })

  it("asks the frame to open search before the engine is started", async () => {
    await mount(rail(project("starting")))
    const told = report("harbor")
    act(() => header().getByRole("button", { name: "Search traks and files" }).click())
    expect(told).toContainEqual({ type: "orkestra:search" })
  })
})
