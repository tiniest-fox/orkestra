/**
 * Tier 2: the project's list drawn before its engine answers — what is off, what still works,
 * what search finds, what a failed start says, and when each control turns on.
 */

import { act, fireEvent, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  answers,
  asked,
  wrote,
  holdAnswer,
  installStart,
  mount,
  pass,
  phoneWide,
  release,
  stands,
  statuses,
} from "./App.start.support"
import type { GoalListDto, TrakListDto } from "./api/types"
import {
  makeCliUsage,
  makeGoal,
  makeHostedProcess,
  makeHostGit,
  makeListing,
  makePullRequestSummary,
  makeTrak,
} from "./fixtures"
import { setProjectStart } from "./projectStart.support"
import { router } from "./routes"
import type * as Slots from "./slots"

vi.mock("./slots", async (real) => ({
  ...(await real<typeof Slots>()),
  useProjectStart: (await import("./projectStart.support")).useFakeProjectStart,
}))

const REVIEW = makeTrak({
  id: "one",
  title: "Rename the settings route",
  state: { _tag: "AwaitingProposal", gate: 1 },
})
const list: TrakListDto = {
  traks: [
    REVIEW,
    makeTrak({
      id: "two",
      title: "Draw the empty state",
      state: { _tag: "Composing" },
      running: true,
    }),
    makeTrak({
      id: "three",
      title: "Write the changelog",
      description: "settings, in the request alone",
      state: { _tag: "Finished" },
      branch: "trak/three",
    }),
  ],
  archived: 4,
}
const parent = makeGoal({
  id: "g1",
  title: "Search everywhere",
  subgoals: [{ id: "g2", title: "Index the archive", status: "live" }],
  subgoalPlan: [],
})
const goals: GoalListDto = {
  goals: [
    parent,
    makeGoal({ id: "g2", title: "Index the archive", parent: { id: "g1", title: "Search" } }),
    makeGoal({ id: "g3", title: "Older goal", state: { _tag: "Done" } }),
  ],
}
const merged = makeListing({
  entries: [
    {
      branch: "trak/three",
      pull: makePullRequestSummary({ state: "merged" }),
    },
  ],
})
const git = makeHostGit({ upstream: { name: "origin/main", ahead: 0, behind: 2 } })
const lists: Slots.HandedLists = {
  list,
  goals,
  forge: merged,
  git,
  usage: [makeCliUsage()],
  processes: [makeHostedProcess({ name: "dev" })],
}

const engine = (): void => {
  answers.set("/api/traks", list)
  answers.set("/api/goals", goals)
  answers.set("/api/git", git)
  answers.set("/api/pull-requests", merged)
  answers.set("/api/processes", { processes: lists.processes })
}

const start = async (): Promise<void> => {
  engine()
  setProjectStart({ stand: "starting", name: "harbor", lists })
  await mount()
}

const isOff = (element: HTMLElement): boolean =>
  element.matches(":disabled") || element.getAttribute("aria-disabled") === "true"

const link = (name: string | RegExp): HTMLElement => screen.getByRole("link", { name })
// The phone's dock and the bar's own door, which only CSS hides there.
const doors = (): readonly HTMLElement[] => screen.getAllByRole("link", { name: "New Trak" })
const door = (at: 0 | 1) => (): HTMLElement => {
  const found = doors()[at]
  if (found === undefined) throw new Error("no such door")
  return found
}
const inSection = (name: string): HTMLElement | null => screen.queryByRole("list", { name })
const button = (name: string | RegExp): HTMLElement => screen.getByRole("button", { name })

const PATHS = ["/api/traks", "/api/goals", "/api/git", "/api/processes"] as const
type Controls = Readonly<Record<(typeof PATHS)[number], readonly (() => HTMLElement)[]>>

/** Each control the list turns off, by the engine's answer that turns it on. */
const DESK: Controls = {
  "/api/traks": [
    () => link("New Trak"),
    () => link("New goal"),
    () => button("Archive — Write the changelog"),
    () => button("Archive all merged traks"),
    () => button("Files"),
  ],
  "/api/goals": [
    () => link("Goal: Search everywhere"),
    () => link(/^Sub-goal: Index the archive/),
    () => link("Goal: Older goal"),
    () => button("Dismiss Older goal"),
  ],
  "/api/git": [
    () => button("Pull"),
    () => button("More git actions"),
    () => button("Project checkout: main"),
  ],
  "/api/processes": [() => button(/^Project checkout's processes/)],
}

const PHONE: Controls = {
  "/api/traks": [
    door(0),
    door(1),
    () => link("New goal"),
    () => button("Archive all merged traks"),
    () => button("Project files"),
  ],
  "/api/goals": DESK["/api/goals"],
  "/api/git": [() => within(screen.getByRole("navigation")).getByRole("button", { name: /pull/i })],
  "/api/processes": DESK["/api/processes"],
}

installStart()

const WIDTHS: readonly (readonly ["desk" | "phone", Controls])[] = [
  ["desk", DESK],
  ["phone", PHONE],
]

describe.each(WIDTHS)("what is off while the engine starts, on a %s", (width, controls) => {
  const all = Object.values(controls).flat()
  beforeEach(() => {
    if (width === "phone") phoneWide()
  })

  it("turns off everything that acts, and keeps no press for later", async () => {
    await start()
    for (const find of all) {
      const control = find()
      expect(isOff(control)).toBe(true)
      // Nothing to tab to: a disabled button, or a link with no address.
      expect(control.hasAttribute("href")).toBe(false)
      expect(control.title).toBe("")
      fireEvent.click(control)
      fireEvent.keyDown(control, { key: "Enter" })
    }
    await pass(1_000)
    expect(router.state.location.pathname).toBe("/")
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(asked).toEqual([])

    await stands("ready", lists)
    await pass(1_000)
    expect(wrote).toEqual([])
    expect(router.state.location.pathname).toBe("/")
  })

  it("turns each control on when its own live answer arrives, on the same element", async () => {
    await start()
    for (const path of PATHS) holdAnswer(path)
    await stands("ready", lists)
    const before = all.map((find) => find())
    expect(before.map(isOff)).not.toContain(false)
    for (const path of PATHS) {
      const mine = controls[path].map((find) => find())
      // oxlint-disable-next-line no-await-in-loop -- one answer at a time is the case
      await release(path)
      expect(mine.map(isOff)).not.toContain(true)
      expect(controls[path].map((find) => find())).toEqual(mine)
    }
  })

  it("keeps the list's controls off when the first live read fails", async () => {
    await start()
    statuses.set("/api/traks", 500)
    await stands("ready", lists)
    expect(button("Retry")).toBeEnabled()
    for (const find of controls["/api/traks"]) expect(isOff(find())).toBe(true)
  })
})

describe.each(WIDTHS)("what works while the engine starts, on a %s", (width, controls) => {
  const all = Object.values(controls).flat()
  beforeEach(() => {
    if (width === "phone") phoneWide()
  })

  it("still folds a section, opens the usage and opens a trak", async () => {
    await start()
    fireEvent.click(button(/^Needs you/))
    expect(screen.queryByRole("list", { name: "Needs you" })).toBeNull()
    fireEvent.click(button(/^Needs you/))

    fireEvent.click(button(/usage/i))
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    if (width === "desk") {
      expect(link("Approve — Rename the settings route")).toHaveAttribute("href", "/traks/one")
    }
    fireEvent.click(link("Rename the settings route"))
    await pass(10)
    expect(router.state.location.pathname).toBe("/traks/one")
    expect(asked).toEqual([])
  })

  it("draws no notification offer and no openers", async () => {
    vi.stubGlobal("Notification", { permission: "default" })
    vi.stubGlobal("PushManager", {})
    await start()
    expect(screen.queryByText(/Get a notification/)).toBeNull()
    expect(screen.queryByRole("button", { name: /terminal|editor/i })).toBeNull()
    await stands("ready", lists)
    expect(screen.getByText(/Get a notification/)).toBeInTheDocument()
  })

  it("searches the handed titles alone, then everything once ready", async () => {
    answers.set("/api/files", { paths: ["src/settings.ts"], bytes: [1] })
    answers.set("/api/files/search", { matches: [], cut: false })
    answers.set("/api/traks/archived", { traks: [{ id: "old", title: "Old settings page" }] })
    await start()
    fireEvent.click(button("Search traks and files"))
    const found = within(screen.getByRole("dialog", { name: "Search" }))
    const field = found.getByPlaceholderText("Search traks")
    const later = "Archived traks and files can be searched once harbor is ready."
    expect(found.getByText(later)).toBeInTheDocument()

    fireEvent.change(field, { target: { value: "settings" } })
    await pass(1_000)
    expect(found.getByRole("link", { name: "Rename the settings route" })).toBeInTheDocument()
    // Its request holds the word, and its title does not.
    expect(found.queryByRole("link", { name: "Write the changelog" })).toBeNull()
    expect(found.getByText(later)).toBeInTheDocument()

    fireEvent.change(field, { target: { value: "nowhere" } })
    expect(found.getByText("No trak title matches “nowhere”.")).toBeInTheDocument()
    expect(asked).toEqual([])

    fireEvent.change(field, { target: { value: "settings" } })
    await stands("ready", lists)
    await pass(1_000)
    expect(field).toBeInTheDocument()
    expect(field).toHaveValue("settings")
    expect(field).toHaveAttribute("placeholder", "Search traks, files and text")
    expect(found.queryByText(later)).toBeNull()
    expect(found.getByText("Old settings page")).toBeInTheDocument()
    expect(found.getByRole("button", { name: "src/settings.ts" })).toBeInTheDocument()
  })

  it("says a failed start over the list, and goes on to the live page", async () => {
    await start()
    const row = screen.getByRole("link", { name: "Rename the settings route" })
    const failure = { reason: "The port was taken.", output: "EADDRINUSE 4870" }
    act(() => setProjectStart({ stand: "failed", name: "harbor", failure, lists }))

    const panel = within(screen.getByRole("alert"))
    expect(panel.getByText("harbor did not start")).toBeInTheDocument()
    expect(panel.getByText("The port was taken.")).toBeInTheDocument()
    expect(panel.getByText("Orkestra keeps trying by itself.")).toBeInTheDocument()
    expect(panel.queryByRole("button", { name: "Try again" })).toBeNull()
    fireEvent.click(panel.getByRole("button", { name: "Output" }))
    expect(panel.getByText("EADDRINUSE 4870")).toBeInTheDocument()
    fireEvent.click(panel.getByRole("button", { name: "Output" }))
    expect(panel.queryByText("EADDRINUSE 4870")).toBeNull()
    for (const find of all) expect(isOff(find())).toBe(true)

    act(() =>
      setProjectStart({ stand: "failed", name: "harbor", failure: { reason: "Again." }, lists }),
    )
    expect(screen.queryByRole("button", { name: "Output" })).toBeNull()

    await stands("starting", lists)
    expect(screen.queryByRole("alert")).toBeNull()
    await stands("ready", lists)
    expect(screen.getByRole("link", { name: "Rename the settings route" })).toBe(row)
    for (const find of all) expect(isOff(find())).toBe(false)
  })
})

it("opens the palette by its shortcut while the engine starts", async () => {
  await start()
  const apple = navigator.platform.startsWith("Mac")
  fireEvent.keyDown(window, { key: "k", metaKey: apple, ctrlKey: !apple })
  expect(screen.getByPlaceholderText("Search traks")).toBeInTheDocument()
})

it("moves a row to its live section, and keeps a folded section folded", async () => {
  await start()
  fireEvent.click(button(/^In progress/))
  answers.set("/api/traks", {
    ...list,
    traks: [{ ...REVIEW, state: { _tag: "Failed", error: "It stopped.", kind: "agent" } }],
  })
  holdAnswer("/api/traks")
  await stands("ready", lists)
  expect(inSection("Needs you")).toBeInTheDocument()
  expect(button(/^In progress/)).toHaveAttribute("aria-expanded", "false")
  await release("/api/traks")
  expect(inSection("Needs you")).toBeNull()
  expect(inSection("Errors")).toBeInTheDocument()
})
