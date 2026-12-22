/**
 * Tier 2: the real page at a phone's width on a host's list, with the `useHostRail` slot
 * answering an open pane of the host's own. What is asserted is which icon the header draws
 * for it. The rail's state arrives over a fake bridge, as `RailPage.drawer.test.tsx` has it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { Telescope } from "lucide-react"
import type { RailBridge, RailStateDto } from "@orkestra/shared/rail"
import type * as Slots from "../../slots"
import type { HostRail } from "../../slots"
import RailPage from "./RailPage"

/* The open pane's icon where a test fills it; read at render. */
const slot = vi.hoisted((): { icon: HostRail["icon"] } => ({ icon: undefined }))
vi.mock("../../slots", async (real) => {
  const slots = await real<typeof Slots>()
  return {
    ...slots,
    useHostRail: (args: Slots.HostRailArgs): HostRail => ({
      ...slots.useHostRail(args),
      open: true,
      title: "Survey",
      icon: slot.icon,
      pane: <p>The host’s pane</p>,
    }),
  }
})

const fakeHost = (): void => {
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
}

const mount = (): ReturnType<typeof render> =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RailPage />
    </QueryClientProvider>,
  )

/** The header's press for the open pane, which holds its icon. */
const findPick = (): Promise<HTMLElement> =>
  screen.findByRole("button", { name: "Survey — switch project" })

beforeEach(() => {
  window.history.replaceState(null, "", "/")
  /* `matchMedia` answers the phone query true and nothing else (`usePhone`'s seam). */
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.startsWith("(max-width"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
  fakeHost()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  delete window.orkestraRail
  slot.icon = undefined
})

describe("RailPage's phone header, over a host's open pane", () => {
  it("draws the icon the host gives, and not the settings gear", async () => {
    slot.icon = Telescope
    mount()

    const pick = await findPick()
    expect(pick.querySelector("svg.lucide-telescope")).toHaveAttribute("aria-hidden", "true")
    expect(pick.querySelector("svg.lucide-settings")).toBeNull()
  })

  it("draws the settings gear where the host gives no icon", async () => {
    mount()

    const pick = await findPick()
    expect(pick.querySelector("svg.lucide-settings")).toHaveAttribute("aria-hidden", "true")
  })
})
