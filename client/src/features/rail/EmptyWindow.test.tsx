/**
 * Tier 2: the real page as a host draws it, at desk and phone widths — a host's own words for
 * its empty window. The rail's state arrives over a fake bridge with `host` set, and the
 * `useHostRail` slot answers with the host's presses and its `empty`, so `RailPage`, `Pane`
 * and `EmptyWindow` draw it as a host build would.
 *
 * The failure worth a test is the host's words drawn over a list that has projects, or public's
 * own copy lost where the host gave none.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { LauncherBridge, RecentProjectDto } from "@orkestra/shared/launcher"
import type { RailBridge, RailStateDto } from "@orkestra/shared/rail"
import type * as Slots from "../../slots"
import type { HostPresses, HostRail } from "../../slots"
import RailPage from "./RailPage"

/* The host's answer where a test fills it; read at render through the getter. */
const slot = vi.hoisted((): { empty: HostRail["empty"] } => ({ empty: undefined }))
vi.mock("../../slots", async (real) => {
  const slots = await real<typeof Slots>()
  return {
    ...slots,
    useHostRail: (args: Slots.HostRailArgs): HostRail => ({
      ...slots.useHostRail(args),
      presses: args.host ? presses : undefined,
      add: args.host,
      empty: slot.empty,
    }),
  }
})

/* Inert: nothing here presses one. */
const presses: HostPresses = {
  search: () => undefined,
  ask: () => undefined,
  start: () => undefined,
  cancel: () => undefined,
  answering: undefined,
  answerSaid: undefined,
  closeSettings: () => undefined,
  openMenu: () => undefined,
}

const REFUSED = {
  title: "None of your accounts can be read right now",
  sentence: "Install the GitHub App on an account again to see its projects.",
}

const atelier: RecentProjectDto = {
  path: "/Users/k/Repos/atelier",
  name: "atelier",
  short: "~/Repos/atelier",
}

/** Both bridges, the rail's state a host's list with nothing selected. */
const fakeHost = (recents: readonly RecentProjectDto[]): void => {
  const state: RailStateDto = { projects: [], host: true }
  window.orkestraRail = {
    state: () => Promise.resolve(state),
    onState: () => () => {},
    select: () => undefined,
    retry: () => undefined,
    remove: () => undefined,
    menu: () => undefined,
    place: () => undefined,
  } satisfies RailBridge
  window.orkestra = {
    recents: () => Promise.resolve(recents),
    onRecents: () => () => {},
    open: () => Promise.resolve(),
    pick: () => Promise.resolve(),
  } satisfies LauncherBridge
}

const mount = (): ReturnType<typeof render> =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RailPage />
    </QueryClientProvider>,
  )

beforeEach(() => {
  window.history.replaceState(null, "", "/")
})
afterEach(() => {
  cleanup()
  delete window.orkestraRail
  delete window.orkestra
  slot.empty = undefined
})

/** Asked once the title is on screen: the rest of what a host's empty window draws. */
const theRestOfTheHostsWords = (): void => {
  expect(screen.getByText(REFUSED.sentence)).toBeDefined()
  expect(screen.queryByText("No projects yet")).toBeNull()
  expect(screen.queryByText(/Add one from your GitHub repositories/u)).toBeNull()
  expect(screen.getByRole("button", { name: "Add from GitHub…" })).toBeDefined()
}

describe("EmptyWindow, on a host's page at a desk's width", () => {
  it("draws the host's title and sentence over an empty list, in place of public's", async () => {
    slot.empty = REFUSED
    fakeHost([])
    mount()

    expect(await screen.findByText(REFUSED.title)).toBeDefined()
    theRestOfTheHostsWords()
  })

  it("keeps public's own words where the host gives none", async () => {
    fakeHost([])
    mount()

    expect(await screen.findByText("No projects yet")).toBeDefined()
    expect(
      screen.getByText("Add one from your GitHub repositories and Orkestra clones it here."),
    ).toBeDefined()
  })

  it("draws the list rather than the host's words when there are projects", async () => {
    slot.empty = REFUSED
    fakeHost([atelier])
    mount()

    expect(await screen.findByRole("button", { name: "atelier — ~/Repos/atelier" })).toBeDefined()
    expect(screen.getByRole("heading", { name: "Projects" })).toBeDefined()
    expect(screen.queryByText(REFUSED.title)).toBeNull()
    expect(screen.queryByText(REFUSED.sentence)).toBeNull()
  })
})

describe("EmptyWindow, on a host's page at a phone's width", () => {
  /* `matchMedia` answers the phone query true and nothing else (`usePhone`'s seam). */
  beforeAll(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.startsWith("(max-width"),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }))
  })
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it("draws the host's title and sentence under the phone's strip", async () => {
    slot.empty = REFUSED
    fakeHost([])
    mount()

    expect(await screen.findByText(REFUSED.title)).toBeDefined()
    theRestOfTheHostsWords()
    // The phone's strip, not the desk's rail, so this is the compact layout.
    expect(screen.queryByRole("navigation", { name: "Projects" })).toBeNull()
  })
})
