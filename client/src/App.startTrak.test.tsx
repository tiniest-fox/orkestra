/**
 * Tier 2: a trak opened before its project's engine answers — what the drawer draws from the
 * handed list, what is off, what a failed start says over it, and how it becomes the live one.
 */

import { act, fireEvent, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  answers,
  asked,
  holdAnswer,
  installStart,
  mount,
  pass,
  phoneWide,
  release,
  stands,
  statuses,
  wrote,
} from "./App.start.support"
import type { TrakStateDto } from "./api/types"
import { makeDetail, makePlan, makeTrak } from "./fixtures"
import { setProjectStart } from "./projectStart.support"
import { router } from "./routes"
import type * as Slots from "./slots"

vi.mock("./slots", async (real) => ({
  ...(await real<typeof Slots>()),
  useProjectStart: (await import("./projectStart.support")).useFakeProjectStart,
}))

const TITLE = "Rename the settings route"
const FILED: TrakStateDto = {
  _tag: "AwaitingHuman",
  gate: 3,
  step: 0,
  kind: "approval",
  filed: true,
}

const row = (state: TrakStateDto) =>
  makeTrak({
    id: "one",
    title: TITLE,
    state,
    branchMoved: true,
    instruction: "Rename it everywhere",
    owner: "u1",
    level: "drive",
  })
const listsAt = (state: TrakStateDto): Slots.HandedLists => ({
  list: {
    traks: [row(state)],
    archived: 0,
    people: [{ user: "u1", login: "maya", name: "Maya" }],
  },
})

const at = async (path: string, state: TrakStateDto = FILED): Promise<Slots.HandedLists> => {
  const lists = listsAt(state)
  answers.set("/api/traks", lists.list)
  const live = makeDetail({
    id: "one",
    plan: makePlan({ title: "Live title" }),
    state: { _tag: "AwaitingProposal", gate: 3 },
  })
  answers.set("/api/traks/one", live)
  setProjectStart({ stand: "starting", name: "harbor", lists })
  await mount()
  await act(() => router.navigate({ to: path }))
  return lists
}

const drawer = () => within(screen.getByRole("complementary", { name: "Trak" }))
const isOff = (name: string | RegExp): void =>
  expect(drawer().getByRole("button", { name })).toBeDisabled()

installStart()

describe.each(["desk", "phone"] as const)("a trak opened early, on a %s", (width) => {
  const phone = width === "phone"
  const away = phone ? "Back" : "Close"
  beforeEach(() => {
    if (phone) phoneWide()
  })

  it("draws what the list knows, turns the rest off, and asks nothing", async () => {
    await at("/traks/one")
    expect(drawer().getByRole("heading", { name: TITLE })).toBeInTheDocument()
    expect(drawer().getByText("one")).toBeInTheDocument()
    expect(drawer().getByText("Output awaiting approval")).toBeInTheDocument()
    expect(drawer().getByText("@maya")).toBeInTheDocument()

    isOff("More options")
    isOff("Changes")
    isOff("Trak")
    expect(drawer().getByRole("textbox")).toBeDisabled()
    if (!phone) {
      expect(drawer().getByText("Rename it everywhere")).toBeInTheDocument()
      isOff("Previous step")
      isOff("Next step")
    }
    await pass(1_000)
    expect(asked).toEqual([])

    fireEvent.click(drawer().getByRole("link", { name: away }))
    await pass(10)
    expect(router.state.location.pathname).toBe("/")
  })

  it.each<[string, TrakStateDto, readonly string[]]>([
    ["a review", FILED, ["Approve", "Recompose"]],
    ["questions", { _tag: "AwaitingHuman", gate: 3, step: 0, kind: "answers" }, ["Send answers"]],
    ["a stopped trak", { _tag: "Failed", error: "x", kind: "agent" }, ["Try again"]],
    ["a finished trak", { _tag: "Finished" }, ["Archive", "Merge"]],
  ])("ends with the card of %s, its presses off for good", async (_, state, presses) => {
    const lists = await at("/traks/one", state)
    for (const name of presses) {
      isOff(name)
      fireEvent.click(drawer().getByRole("button", { name }))
    }
    // Held: on ready the detail is still out, so what is on screen is still the early card.
    holdAnswer("/api/traks/one")
    await stands("ready", lists)
    await pass(1_000)
    for (const name of presses) isOff(name)
    expect(wrote).toEqual([])
  })

  it("says where the project stands in one header alone", async () => {
    await at("/traks/one")
    const [bar] = screen.getAllByRole("banner")
    if (bar === undefined) throw new Error("no bar")
    expect(screen.getAllByText("Starting…")).toHaveLength(1)
    expect(within(bar).queryByText("Starting…") !== null).toBe(phone)
    expect(drawer().queryByText("Starting…") !== null).toBe(!phone)
  })

  it("fills in as the same drawer once its own detail arrives", async () => {
    const lists = await at("/traks/one")
    const frame = screen.getByRole("complementary", { name: "Trak" })
    const leave = drawer().getByRole("link", { name: away })
    const changes = drawer().getByRole("button", { name: "Changes" })
    act(() => leave.focus())
    holdAnswer("/api/traks/one")
    await stands("ready", lists)
    // The live list has answered, and dropped the handed one, before the detail has.
    expect(drawer().getByRole("heading", { name: TITLE })).toBeInTheDocument()
    expect(drawer().getByText("Output awaiting approval")).toBeInTheDocument()
    expect(changes).toBeDisabled()

    await release("/api/traks/one")
    expect(drawer().getByRole("heading", { name: "Live title" })).toBeInTheDocument()
    expect(drawer().queryByText("Output awaiting approval")).toBeNull()
    expect(drawer().getByRole("textbox", { name: "Say something to the agent" })).toBeEnabled()
    expect(changes).toBeEnabled()
    expect(changes).toBeInTheDocument()
    expect(screen.getByRole("complementary", { name: "Trak" })).toBe(frame)
    expect(leave).toHaveFocus()
  })
})

describe.each(["desk", "phone"] as const)("where the lists or the start fail, on a %s", (width) => {
  const away = width === "phone" ? "Back" : "Close"
  beforeEach(() => {
    if (width === "phone") phoneWide()
  })

  it("says a failed start above the message box, and goes on to the live trak", async () => {
    const lists = await at("/traks/one")
    const failure = { reason: "The port was taken.", output: "EADDRINUSE 4870" }
    act(() => setProjectStart({ stand: "failed", name: "harbor", failure, lists }))
    // One panel on the page, and it is the drawer's.
    const panel = within(screen.getByRole("alert"))
    expect(drawer().getByRole("alert")).toBe(screen.getByRole("alert"))
    fireEvent.click(panel.getByRole("button", { name: "Output" }))
    expect(panel.getByText("EADDRINUSE 4870")).toBeInTheDocument()
    expect(
      drawer().getByText("The conversation appears here once harbor starts."),
    ).toBeInTheDocument()
    isOff("Approve")
    expect(screen.getByText("Did not start")).toBeInTheDocument()

    await stands("starting", lists)
    expect(screen.queryByRole("alert")).toBeNull()
    await stands("ready", lists)
    expect(drawer().getByRole("heading", { name: "Live title" })).toBeInTheDocument()
  })

  it.each([
    ["/goals/g1", "Goal"],
    ["/goals/new", "New Goal"],
    ["/traks/new", "New Trak"],
    ["/traks/elsewhere", "Trak"],
  ])("draws the loading state for %s, with a way back, until ready", async (path, label) => {
    const lists = await at(path)
    const open = () => within(screen.getByRole("complementary", { name: label }))
    expect(open().getByText("Loading…", { selector: ".sr-only" })).toBeInTheDocument()
    expect(open().getByRole("link", { name: away })).toBeInTheDocument()
    expect(open().queryByText(/not found|could not/i)).toBeNull()
    act(() => setProjectStart({ stand: "failed", name: "harbor", lists }))
    expect(open().getByRole("alert")).toBe(screen.getByRole("alert"))
    expect(asked).toEqual([])

    await stands("ready", lists)
    expect(asked).toContain("/api/traks")
    if (path === "/traks/new")
      expect(open().getByRole("heading", { name: "New Trak" })).toBeInTheDocument()
  })
})

it("draws today's failure where the trak's first live read fails", async () => {
  const lists = await at("/traks/one")
  statuses.set("/api/traks/one", 500)
  await stands("ready", lists)
  expect(screen.getByText("Could not load this trak")).toBeInTheDocument()
})
