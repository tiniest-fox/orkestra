/**
 * The messages between a host's page and a project's frame, both ends in one document:
 * happy-dom's `window.parent` is the window itself, so a message a frame sends to its page
 * is caught on `postMessage` and handed to the page's watcher as the event a browser
 * would raise.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { tellDrawer, tellOpen, tellStep, watchHost, watchScreens } from "./frame"
import type { FrameOpen, HostAsks, Step } from "./frame"

const origin = window.location.origin

/**
 * A frame's window, as the page sees it: something with a `location` and a `postMessage`.
 * happy-dom loads no frame's page here, so a mounted iframe has no window to hand.
 */
const fakeFrame = (): Window => {
  const frame = { location: {}, postMessage: (_message: unknown, _to: string): void => {} }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the page reads a frame's window only through these two members
  return frame as unknown as Window
}

/** Raise one message on this window, as a browser does when another window posts it. */
const deliver = (data: unknown, source: Window | null, from = origin): void => {
  window.dispatchEvent(new MessageEvent("message", { data, origin: from, source }))
}

/** Every message posted on this window — a frame telling its page — caught, not delivered. */
const catchPosts = (): unknown[] => {
  const caught: unknown[] = []
  vi.spyOn(window, "postMessage").mockImplementation((message: unknown) => {
    caught.push(message)
  })
  return caught
}

const asks = () => ({
  onSearch: vi.fn<HostAsks["onSearch"]>(),
  onHeader: vi.fn<HostAsks["onHeader"]>(),
  onShown: vi.fn<HostAsks["onShown"]>(),
  onDrawer: vi.fn<HostAsks["onDrawer"]>(),
})

const stops: (() => void)[] = []
afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe("a frame's report of its drawer, on the host's page", () => {
  it("carries the trak and the width, and absent trak once the drawer closes", () => {
    const post = catchPosts()
    const onOpen = vi.fn<(open: FrameOpen) => void>()
    stops.push(watchScreens({ onScreen: () => {}, onOpen }))
    const frame = fakeFrame()

    tellOpen("t-1", true)
    deliver(post.at(-1), frame)
    tellOpen(undefined, false)
    deliver(post.at(-1), frame)

    expect(onOpen.mock.calls).toEqual([
      [{ base: "/", trak: "t-1", goal: undefined, wide: true }],
      [{ base: "/", trak: undefined, goal: undefined, wide: false }],
    ])
  })

  it("carries the goal the drawer holds, and no trak beside it", () => {
    const post = catchPosts()
    const onOpen = vi.fn<(open: FrameOpen) => void>()
    stops.push(watchScreens({ onScreen: () => {}, onOpen }))

    tellOpen(undefined, false, "g-1")
    deliver(post.at(-1), fakeFrame())

    expect(post.at(-1)).toEqual({ type: "orkestra:open", base: "/", goal: "g-1", wide: false })
    expect(onOpen).toHaveBeenCalledWith({ base: "/", trak: undefined, goal: "g-1", wide: false })
  })

  it("reads a report with no width and no goal field, as an older frame's", () => {
    const onOpen = vi.fn<(open: FrameOpen) => void>()
    stops.push(watchScreens({ onScreen: () => {}, onOpen }))
    deliver({ type: "orkestra:open", base: "/p/x/", trak: "t-1" }, fakeFrame())
    expect(onOpen).toHaveBeenCalledWith({
      base: "/p/x/",
      trak: "t-1",
      goal: undefined,
      wide: false,
    })
  })

  it("carries a step", () => {
    const post = catchPosts()
    const onStep = vi.fn<(base: string, step: Step) => void>()
    stops.push(watchScreens({ onScreen: () => {}, onStep }))

    tellStep("previous")
    deliver(post.at(-1), fakeFrame())

    expect(onStep).toHaveBeenCalledWith("/", "previous")
  })

  it("ignores a report from another origin, from no frame, or of the wrong shape", () => {
    const onOpen = vi.fn<(open: FrameOpen) => void>()
    const onStep = vi.fn<(base: string, step: Step) => void>()
    stops.push(watchScreens({ onScreen: () => {}, onOpen, onStep }))

    deliver({ type: "orkestra:open", base: "/", trak: "t-1" }, fakeFrame(), "https://elsewhere")
    deliver({ type: "orkestra:step", base: "/", step: "next" }, null)
    deliver({ type: "orkestra:open", base: 1 }, fakeFrame())
    deliver({ type: "orkestra:open", base: "/", goal: 1 }, fakeFrame())
    deliver({ type: "orkestra:step", base: "/", step: "sideways" }, fakeFrame())

    expect(onOpen).not.toHaveBeenCalled()
    expect(onStep).not.toHaveBeenCalled()
  })
})

describe("the page's word on drawer-only mode, in the frame", () => {
  it("reaches the frame with the trak or the goal to open, and with neither when it ends", () => {
    const on = asks()
    stops.push(watchHost(on))
    const frame = fakeFrame()
    const told: unknown[] = []
    vi.spyOn(frame, "postMessage").mockImplementation((message: unknown, to?: unknown) => {
      told.push(message)
      expect(to).toBe(origin)
    })

    tellDrawer(frame, true, "t-1")
    deliver(told[0], window.parent)
    tellDrawer(frame, true, undefined, "g-1")
    deliver(told[1], window.parent)
    tellDrawer(frame, false)
    deliver(told[2], window.parent)

    // A trak's message is the one a client that knows no goals reads.
    expect(told[0]).toEqual({ type: "orkestra:drawer", only: true, trak: "t-1" })
    expect(on.onDrawer.mock.calls).toEqual([
      [true, "t-1", undefined],
      [true, undefined, "g-1"],
      [false, undefined, undefined],
    ])
  })

  it("ignores a word from another origin, from a window not its parent, or of the wrong shape", () => {
    const on = asks()
    stops.push(watchHost(on))

    deliver({ type: "orkestra:drawer", only: true }, window.parent, "https://elsewhere")
    deliver({ type: "orkestra:drawer", only: true }, fakeFrame())
    deliver({ type: "orkestra:drawer", only: "yes" }, window.parent)

    expect(on.onDrawer).not.toHaveBeenCalled()
  })
})

const press = (key: string, target: EventTarget = document.body, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init }))

const isStep = (message: unknown): boolean =>
  typeof message === "object" &&
  message !== null &&
  "type" in message &&
  message.type === "orkestra:step"

const steps = (post: readonly unknown[]): unknown[] => post.filter(isStep)

describe("j and k in a frame", () => {
  it("are handed to the page as steps while the drawer is shown alone, and not after", () => {
    stops.push(watchHost(asks()))
    const post = catchPosts()

    press("j")
    expect(steps(post)).toEqual([])

    deliver({ type: "orkestra:drawer", only: true }, window.parent)
    press("j")
    press("k")
    expect(steps(post)).toEqual([
      { type: "orkestra:step", base: "/", step: "next" },
      { type: "orkestra:step", base: "/", step: "previous" },
    ])

    deliver({ type: "orkestra:drawer", only: false }, window.parent)
    press("j")
    expect(steps(post)).toHaveLength(2)
  })

  it("stay where they are typed, and are not steps with a modifier", () => {
    stops.push(watchHost(asks()))
    const post = catchPosts()
    deliver({ type: "orkestra:drawer", only: true }, window.parent)
    const input = document.createElement("input")
    const area = document.createElement("textarea")
    const rich = document.createElement("div")
    rich.contentEditable = "true"
    document.body.append(input, area, rich)

    press("j", input)
    press("k", area)
    press("j", rich)
    press("j", document.body, { metaKey: true })
    press("k", document.body, { ctrlKey: true })

    expect(steps(post)).toEqual([])
    input.remove()
    area.remove()
    rich.remove()
    deliver({ type: "orkestra:drawer", only: false }, window.parent)
  })
})
