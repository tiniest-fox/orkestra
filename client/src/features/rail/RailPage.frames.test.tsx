/**
 * Tier 2: which projects a host's page keeps a frame for as their engines stop and start,
 * and what each frame is told. The rail's state arrives over a fake bridge with `host` set,
 * and each frame is a stand-in window, as `RailPage.drawer.test.tsx` has them.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { act, cleanup, render, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { RailBridge, RailProjectDto, RailStateDto } from "@orkestra/shared/rail"
import RailPage from "./RailPage"

const project = (name: string, engine: RailProjectDto["engine"] = "started"): RailProjectDto => ({
  path: `/repos/${name}`,
  name,
  short: `~/${name}`,
  engine,
  href: `/p/${name}/`,
})

/** The host's list, with `selected` open. */
const listing = (selected: string, projects: readonly RailProjectDto[]): RailStateDto => ({
  projects,
  host: true,
  selected: `/repos/${selected}`,
})

const listeners = new Set<(state: unknown) => void>()

/** Hand the page a state, and wait out the zero timer TanStack tells its readers on. */
const push = (state: RailStateDto): Promise<void> =>
  act(async () => {
    listeners.forEach((listener) => listener(state))
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

const mount = (state: RailStateDto): void => {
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
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RailPage />
    </QueryClientProvider>,
  )
}

const frameOf = (name: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`iframe[title="${name}"]`)

const framed = (name: string): Promise<void> => waitFor(() => expect(frameOf(name)).not.toBeNull())

/** A project's client: it reports whether it holds an entry, and keeps each `shown` it is told. */
const fakeClient = (name: string) => {
  const shown: unknown[] = []
  const frame = {
    location: {},
    postMessage: (message: unknown): void => {
      if (typeof message === "object" && message !== null && "shown" in message)
        shown.push(message.shown)
    },
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the page reads a frame's window only through these two members
  const source = frame as unknown as Window
  return {
    shown,
    report: (held: boolean): void => {
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "orkestra:screen", base: `/p/${name}/`, held },
            origin: window.location.origin,
            source,
          }),
        )
      })
    },
  }
}

const A = project("harbor")
const B = project("quay")

/** Both projects visited, A selected and holding an entry over its list, B hidden and told so. */
const holdingA = async () => {
  mount(listing("quay", [A, B]))
  await framed("quay")
  const b = fakeClient("quay")
  b.report(false)
  await push(listing("harbor", [A, B]))
  const a = fakeClient("harbor")
  a.report(true)
  expect(b.shown.at(-1)).toBe(false)
  return { a, b }
}

beforeEach(() => {
  window.history.replaceState(null, "", "/")
})
afterEach(() => {
  cleanup()
  listeners.clear()
  delete window.orkestraRail
})

describe("RailPage, when a frame holding a back entry goes", () => {
  it("tells the next selected frame it is shown after the engine failed", async () => {
    const { b } = await holdingA()
    const failed = project("harbor", "failed")
    await push(listing("harbor", [failed, B]))
    expect(frameOf("harbor")).toBeNull()

    await push(listing("quay", [failed, B]))
    expect(b.shown.at(-1)).toBe(true)
  })

  it("tells the next selected frame it is shown after the project was removed", async () => {
    const { b } = await holdingA()
    await push(listing("quay", [B]))
    expect(frameOf("harbor")).toBeNull()
    expect(b.shown.at(-1)).toBe(true)
  })

  it("forgets the old frame's entry where the engine started again", async () => {
    const { b } = await holdingA()
    await push(listing("harbor", [project("harbor", "starting"), B]))
    await push(listing("harbor", [A, B]))
    expect(frameOf("harbor")).not.toBeNull()

    await push(listing("quay", [A, B]))
    expect(b.shown.at(-1)).toBe(true)
  })

  it("still waits for a frame that is mounted to give its entry up", async () => {
    const { a, b } = await holdingA()
    await push(listing("quay", [A, B]))
    expect(a.shown.at(-1)).toBe(false)
    expect(b.shown.at(-1)).toBe(false)

    a.report(false)
    expect(b.shown.at(-1)).toBe(true)
  })
})

describe("RailPage, when a project's engine restarts", () => {
  it("mounts no frame for a project not selected, until it is selected", async () => {
    await holdingA()
    await push(listing("quay", [A, B]))
    const kept = frameOf("harbor")
    expect(kept).not.toBeNull()

    await push(listing("quay", [project("harbor", "starting"), B]))
    expect(frameOf("harbor")).toBeNull()
    await push(listing("quay", [A, B]))
    expect(frameOf("harbor")).toBeNull()

    await push(listing("harbor", [A, B]))
    expect(frameOf("harbor")).not.toBeNull()
  })
})
