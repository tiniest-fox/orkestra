/**
 * Tier 2: what a host's page draws while a project's engine starts, and how that gives way to
 * the project's frame. The rail arrives over a fake bridge with `host` set, each frame is a
 * stand-in window, and any request at all is caught. How the two screens look, and the fade,
 * are `e2e/rail.phone.spec.ts`'s.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { setupServer } from "msw/node"
import type { RailBridge, RailProjectDto, RailStateDto } from "@orkestra/shared/rail"
import { clearTrakListCopies, saveTrakListCopy } from "../../api/trakListCopy"
import { makeAgent, makeGoal, makeHostGit, makeTrak } from "../../fixtures"
import type * as Slots from "../../slots"
import type { HostRail } from "../../slots"
import RailPage from "./RailPage"
import WaitingScreen from "./WaitingScreen"

const slot = vi.hoisted((): { person: string | undefined; drawer: HostRail["drawer"] } => ({
  person: undefined,
  drawer: undefined,
}))
vi.mock("../../slots", async (real) => {
  const slots = await real<typeof Slots>()
  return {
    ...slots,
    useSignedInPerson: () => slot.person,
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
  ...over,
})
const QUAY = project("started", { path: "/srv/quay", name: "quay", href: "/p/quay/" })

const rail = (first: RailProjectDto, selected: string = first.path): RailStateDto => ({
  projects: [first, QUAY],
  host: true,
  selected,
})

const listeners = new Set<(state: unknown) => void>()
const settle = (ms = 0): Promise<void> =>
  act(async () => {
    await new Promise((done) => setTimeout(done, ms))
  })
const push = async (state: RailStateDto): Promise<void> => {
  act(() => listeners.forEach((listener) => listener(state)))
  await settle()
}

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

/** What the project's client says of its screen. No `drawn` is a client from before the field. */
const report = (drawn?: boolean): unknown[] => {
  const told: unknown[] = []
  const frame = { location: {}, postMessage: (message: unknown) => told.push(message) }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the page reads a frame's window only through these two members
  const source = frame as unknown as Window
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "orkestra:screen", base: "/p/harbor/", held: false, drawn },
        origin: window.location.origin,
        source,
      }),
    )
  })
  return told
}

const save = (): void => {
  saveTrakListCopy("/p/harbor/", "kit", Date.now(), {
    list: { traks: [makeTrak({ title: "Pick a queue", running: true })], archived: 0 },
    goals: { goals: [makeGoal({ title: "Reach the beta" })] },
    agents: [makeAgent()],
    pulls: [],
    files: [],
    git: makeHostGit(),
  })
}

const frame = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('iframe[title="harbor"]')
/** By its words, because a page with nothing selected has a status of its own. */
const band = (): HTMLElement | null =>
  screen.queryAllByRole("status").find((node) => node.textContent.startsWith("Starting")) ?? null
const greyed = (): HTMLElement | null =>
  screen.queryByText("Pick a queue")?.closest<HTMLElement>("[inert]") ?? null
const isStarting = (): void => {
  expect(band()).toHaveTextContent("Starting harborWaiting for its engine to answer.")
}

const passes = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}
/** The phone header's search. */
const search = (): HTMLElement =>
  within(document.querySelector("header") ?? document.body).getByRole("button", {
    name: "Search traks and files",
  })

const asked: string[] = []
const server = setupServer()
server.events.on("request:start", ({ request }) => {
  asked.push(request.url)
})

beforeAll(() => server.listen({ onUnhandledFrame: "error" }))
afterAll(() => server.close())
beforeEach(() => {
  window.localStorage.clear()
  slot.person = "kit"
  asked.length = 0
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  listeners.clear()
  slot.drawer = undefined
  delete window.orkestraRail
})

describe("a project that is starting", () => {
  it("draws its remembered list inert under the band, whole, and asks for nothing", async () => {
    save()
    await mount(rail(project("starting", { phase: "engine" })))
    isStarting()
    const list = greyed()
    expect(list).toHaveClass("grayscale", "opacity-45", "overflow-clip", "**:animate-none!")
    expect(list).toHaveTextContent("Reach the beta")
    expect(list?.querySelector('[aria-label="Search traks and files"]')).not.toBeNull()
    expect(list?.querySelector("footer")).not.toBeNull()
    expect(list?.contains(band())).toBe(false)
    await settle(50)
    expect(asked).toEqual([])
  })

  it.each([
    ["there is no copy", () => undefined],
    [
      "the copy is somebody else's",
      () => {
        save()
        slot.person = "sam"
      },
    ],
    [
      "nobody is named",
      () => {
        save()
        slot.person = undefined
      },
    ],
  ])("draws placeholder rows where %s, in the same words with no phase", async (_, arrange) => {
    arrange()
    await mount(rail(project("starting")))
    isStarting()
    expect(greyed()).toBeNull()
    expect(document.querySelector(".animate-pulse")).not.toBeNull()
    expect(screen.queryByRole("contentinfo")).toBeNull()
  })

  it("stops drawing the copy once every copy is cleared", async () => {
    save()
    await mount(rail(project("starting")))
    expect(greyed()).not.toBeNull()
    act(clearTrakListCopies)
    expect(greyed()).toBeNull()
    isStarting()
  })

  it("gives way to the failure when the start fails", async () => {
    save()
    await mount(rail(project("starting")))
    await push(rail(project("failed", { failure: { reason: "It exited." } })))
    expect(screen.getByRole("alert")).toHaveTextContent("harbor did not start")
    expect(band()).toBeNull()
    expect(greyed()).toBeNull()
  })

  it("leaves a clone in progress its own pane", async () => {
    await mount(rail(project("starting", { progress: 40 })))
    expect(screen.getByRole("heading", { name: "Cloning harbor" })).toBeInTheDocument()
    expect(band()).toBeNull()
  })
})

describe("the change to awake", () => {
  it("covers the frame until it has drawn, tells it it is shown, then fades off it", async () => {
    save()
    await mount(rail(project("starting")))
    await push(rail(project("started")))
    expect(frame()).toHaveAttribute("inert")
    const told = report(false)
    expect(told).toContainEqual({ type: "orkestra:shown", shown: true })
    expect(greyed()).not.toBeNull()

    report(true)
    expect(greyed()).toBeNull()
    expect(frame()).not.toHaveAttribute("inert")
    expect(band()).toHaveClass("animate-leave", "motion-reduce:hidden")
    expect(document.querySelector(".backdrop-grayscale")).toHaveClass("animate-leave")
    await waitFor(() => expect(band()).toBeNull())
    expect(document.querySelector(".backdrop-grayscale")).toBeNull()
  })

  it("drops the placeholder rows at once, with only the band to fade", async () => {
    await mount(rail(project("starting")))
    await push(rail(project("started")))
    report(true)
    expect(document.querySelector(".animate-pulse")).toBeNull()
    expect(document.querySelector(".backdrop-grayscale")).toBeNull()
    expect(band()).toHaveClass("animate-leave")
  })

  it("uncovers a client too old to say it has drawn, on its first report", async () => {
    await mount(rail(project("starting")))
    await push(rail(project("started")))
    report()
    await waitFor(() => expect(band()).toBeNull())
    expect(frame()).not.toBeNull()
  })

  it("uncovers a frame that loaded and never spoke, and not one that says it is still drawing", async () => {
    await mount(rail(project("starting")))
    await push(rail(project("started")))
    vi.useFakeTimers()
    const loaded = frame()
    if (loaded === null) throw new Error("no frame")
    fireEvent.load(loaded)
    report(false)
    passes(60_000)
    isStarting()

    // The same project again, with a frame that says nothing.
    act(() => listeners.forEach((listener) => listener(rail(project("starting")))))
    passes(1)
    act(() => listeners.forEach((listener) => listener(rail(project("started")))))
    passes(1)
    const again = frame()
    if (again === null) throw new Error("no frame")
    fireEvent.load(again)
    passes(2_900)
    isStarting()
    passes(200)
    passes(300)
    expect(band()).toBeNull()
  })

  it("draws no waiting screen over a project already started when it is selected", async () => {
    await mount(rail(project("started")))
    expect(frame()).not.toBeNull()
    expect(band()).toBeNull()
  })
})

describe("a project's page other than its list", () => {
  const strip = <nav aria-label="Inbox steps">Step</nav>
  const placed = {
    path: "/srv/harbor",
    strip,
    onDrawerOpen: vi.fn<() => void>(),
    onDrawerStep: vi.fn<() => void>(),
  }

  it.each([
    ["trak", { trak: "t-1" }, "/p/harbor/traks/t-1"],
    ["goal", { goal: "g-1" }, "/p/harbor/goals/g-1"],
  ])(
    "draws the loading screen in the drawer for a %s, copy or not, then its frame there",
    async (_, named, src) => {
      save()
      slot.drawer = { ...placed, ...named }
      // Nothing is selected, which is when a host places a drawer.
      const nothing: RailStateDto = { projects: [project("asleep"), QUAY], host: true }
      await mount(nothing)
      isStarting()
      expect(greyed()).toBeNull()
      const steps = screen.getByRole("navigation", { name: "Inbox steps" })
      const box = steps.closest(".w-drawer")
      expect(box?.contains(band())).toBe(true)

      await push({ ...nothing, projects: [project("started"), QUAY] })
      expect(frame()).toHaveAttribute("src", src)
      expect(box?.contains(frame())).toBe(true)
      // The same strip, never drawn again.
      expect(screen.getByRole("navigation", { name: "Inbox steps" })).toBe(steps)
      report(true)
      await waitFor(() => expect(band()).toBeNull())
    },
  )

  it("draws the failure in the drawer when the start fails", async () => {
    slot.drawer = { ...placed, trak: "t-1" }
    await mount({ projects: [project("starting"), QUAY], host: true })
    await push({ projects: [project("failed"), QUAY], host: true })
    const box = screen.getByRole("navigation", { name: "Inbox steps" }).closest(".w-drawer")
    expect(box?.contains(screen.getByRole("alert"))).toBe(true)
    expect(band()).toBeNull()
  })
})

describe("a project that is asleep", () => {
  const owed = [makeTrak({ state: { _tag: "AwaitingProposal", gate: 1 } })]

  it("reads on the rail as a started one, and has no frame and no waiting screen unselected", async () => {
    await mount(rail(project("started", { traks: owed })))
    const tile = screen.getByRole("button", { name: "harbor, 1 waiting on you" })
    await push(rail(project("started", { traks: owed }), QUAY.path))
    const drawn = tile.outerHTML
    expect(frame()).not.toBeNull()

    await push(rail(project("asleep", { traks: owed }), QUAY.path))
    expect(tile.outerHTML).toBe(drawn)
    expect(frame()).toBeNull()
    expect(band()).toBeNull()
  })

  it("draws the starting project's screen once selected, and starts nothing", async () => {
    save()
    await mount(rail(project("asleep")))
    isStarting()
    expect(greyed()).not.toBeNull()
    expect(asked).toEqual([])
  })
})

describe("the phone's header", () => {
  it("keeps search off until the project is awake", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.startsWith("(max-width"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    save()
    await mount(rail(project("starting")))
    expect(greyed()?.querySelector("header")).toBeNull()
    expect(greyed()?.querySelector('nav[aria-label="Start a trak"]')).not.toBeNull()
    await push(rail(project("started")))
    report(false)
    expect(search()).toBeDisabled()
    report(true)
    expect(search()).toBeEnabled()
  })
})

describe("WaitingScreen, rendered alone by a host", () => {
  it("needs no provider, and draws the greyed list only where it may", () => {
    save()
    const { rerender } = render(<WaitingScreen name="harbor" href="/p/harbor/" list={false} />)
    isStarting()
    expect(greyed()).toBeNull()
    rerender(<WaitingScreen name="harbor" href="/p/harbor/" list />)
    expect(greyed()).not.toBeNull()
  })
})
