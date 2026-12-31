/**
 * Tier 2: the whole app drawn before its engine answers, and its handover to the live page.
 *
 * What is asserted is what the engine would receive — every request, stream and worker file —
 * beside what is on screen. The gate is three files over one answer (`useEarlyPage`,
 * `api/seen.ts`, `quietQueries.ts`), so only the composition can show that nothing leaves.
 */

import { MutationObserver, type QueryClient } from "@tanstack/react-query"
import { act, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  asked,
  HANDED,
  holdAnswer,
  installStart,
  mount,
  pass,
  phoneWide,
  release,
  stands,
  statuses,
} from "./App.start.support"
import { useAnswered } from "./hooks/useEarlyPage"
import { setProjectStart } from "./projectStart.support"
import { POLL_MS, queryKeys } from "./queryCache"
import { router } from "./routes"
import type * as Slots from "./slots"

vi.mock("./slots", async (real) => ({
  ...(await real<typeof Slots>()),
  useProjectStart: (await import("./projectStart.support")).useFakeProjectStart,
  useSignedInPerson: () => "ada",
}))

/** Whether the engine has answered with the list, as a control would ask. */
const Probe = () => <output>{useAnswered("list") ? "on" : "off"}</output>

const probed = (
  <div data-probe>
    <Probe />
  </div>
)

const probe = (): string | null | undefined =>
  document.querySelector("[data-probe] output")?.textContent

installStart()

describe("an ordinary page", () => {
  it.each([
    ["with no answer from the slot", undefined],
    // The order below is the one the client had before the slot existed.
    ["with an answer that has no lists", { stand: "starting", name: "harbor", lists: undefined }],
  ] as const)("sends its first requests as it always has, %s", async (_, start) => {
    setProjectStart(start)
    await mount(probed)
    expect(asked).toEqual([
      "worker",
      "/api/session",
      "/api/openers",
      "/api/agents",
      "/api/models",
      "stream",
      "/api/traks",
      "/api/git",
      "/api/processes",
      "/api/usage",
      "/api/goals",
    ])
    expect(screen.getByText("Live row")).toBeInTheDocument()
    expect(screen.queryByText("Starting…")).toBeNull()
    expect(probe()).toBe("on")
  })

  it("stays ordinary when lists arrive after its first render", async () => {
    await mount(probed)
    asked.length = 0
    await stands("starting")
    await pass(POLL_MS)
    expect(asked).toContain("/api/traks")
    expect(screen.queryByText("Starting…")).toBeNull()
  })
})

describe.each(["desk", "phone"] as const)("a page whose engine is starting, on a %s", (width) => {
  beforeEach(() => {
    if (width === "phone") phoneWide()
  })

  it("draws the handed rows and sends nothing, whatever asks", async () => {
    setProjectStart({ stand: "starting", name: "harbor", lists: { list: HANDED } })
    const client = await mount(probed)
    expect(screen.getByText("Remembered row")).toBeInTheDocument()

    await pass(POLL_MS * 5)
    await act(() => client.invalidateQueries())
    window.dispatchEvent(new Event("offline"))
    window.dispatchEvent(new Event("online"))
    window.dispatchEvent(new Event("focus"))
    const mutationFn = vi.fn<() => Promise<void>>(() => Promise.resolve())
    void new MutationObserver(client, { mutationFn }).mutate()
    await stands("failed")
    await pass(POLL_MS * 5)

    expect(asked).toEqual([])
    expect(mutationFn).not.toHaveBeenCalled()
    expect(screen.getByText("Remembered row")).toBeInTheDocument()
  })

  it("says so in the bar, and stops once ready", async () => {
    setProjectStart({ stand: "starting", name: "harbor", lists: { list: HANDED } })
    await mount(probed)
    const bar = within(screen.getByRole("banner"))
    expect(bar.getByRole("status")).toHaveTextContent("Starting…")
    await stands("failed")
    expect(bar.getByRole("status")).toHaveTextContent("Did not start")
    await stands("ready")
    expect(bar.queryByRole("status")).toBeNull()
    expect(bar.getByText("Starting…")).toHaveClass("animate-leave")
    await pass(200)
    expect(bar.queryByText("Starting…")).toBeNull()
  })
})

const starting = async (): Promise<QueryClient> => {
  setProjectStart({ stand: "starting", name: "harbor", lists: { list: HANDED } })
  return mount(probed)
}

describe("the handover to the engine", () => {
  it("asks everything on ready, and keeps the handed rows until the list answers", async () => {
    await starting()
    const main = screen.getByRole("main")
    holdAnswer("/api/traks")
    await stands("ready")

    expect(asked).toEqual(
      expect.arrayContaining(["worker", "stream", "/api/session", "/api/traks", "/api/git"]),
    )
    expect(asked[0]).toBe("worker")
    expect(screen.getByText("Remembered row")).toBeInTheDocument()
    expect(probe()).toBe("off")

    await release("/api/traks")
    expect(screen.getByText("Live row")).toBeInTheDocument()
    expect(screen.queryByText("Remembered row")).toBeNull()
    expect(probe()).toBe("on")
    expect(screen.getByRole("main")).toBe(main)
  })

  it("never draws a handed list again, even once the live answer has left the cache", async () => {
    const client = await starting()
    await stands("ready")
    expect(screen.getByText("Live row")).toBeInTheDocument()
    holdAnswer("/api/traks")
    act(() => client.removeQueries({ queryKey: queryKeys.traks }))
    await act(() => router.navigate({ to: "/traks/new" }))
    await pass(POLL_MS)
    expect(screen.queryByText("Remembered row")).toBeNull()
  })

  it("keeps the rows under Retry, and the controls off, when the first read fails", async () => {
    await starting()
    statuses.set("/api/traks", 500)
    await stands("ready")
    expect(screen.getByText("Remembered row")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument()
    expect(probe()).toBe("off")
  })

  it("writes no handed list to the cache or to storage", async () => {
    const client = await starting()
    holdAnswer("/api/traks")
    await stands("ready")
    await pass(5_000)
    expect(client.getQueryData(queryKeys.traks)).toBeUndefined()
    expect(JSON.stringify(Object.entries(window.localStorage))).not.toContain("Remembered row")
    // The live list is saved, which shows that this page does save.
    await release("/api/traks")
    await pass(5_000)
    expect(JSON.stringify(Object.entries(window.localStorage))).toContain("Live row")
  })

  it("goes live from failed through starting, and no later answer holds it again", async () => {
    await starting()
    await stands("failed")
    await stands("starting")
    await stands("ready")
    expect(screen.getByText("Live row")).toBeInTheDocument()
    await pass(200)
    await stands("starting")
    asked.length = 0
    await pass(POLL_MS)
    expect(asked).toContain("/api/traks")
    expect(screen.queryByText("Starting…")).toBeNull()
  })

  it("asks at once where the first answer is ready, with the rows already drawn", async () => {
    holdAnswer("/api/traks")
    setProjectStart({ stand: "ready", name: "harbor", lists: { list: HANDED } })
    await mount(probed)
    expect(asked).toContain("/api/traks")
    expect(screen.getByText("Remembered row")).toBeInTheDocument()
    expect(screen.queryByText("Starting…")).toBeNull()
  })

  it("draws the login where the engine refuses the session after ready", async () => {
    await starting()
    statuses.set("/api/session", 401)
    await stands("ready")
    expect(screen.getByLabelText("Passphrase")).toBeInTheDocument()
    expect(screen.queryByText("Remembered row")).toBeNull()
  })
})

it("leaves the desk's bar quiet while a trak is open over it", async () => {
  await starting()
  const bar = screen.getByRole("banner")
  expect(within(bar).getByRole("status")).toBeInTheDocument()
  await act(() => router.navigate({ to: "/traks/$id", params: { id: "one" } }))
  expect(within(bar).queryByRole("status")).toBeNull()
  expect(asked).toEqual([])
})
