// Tier 1: the words a goal's state is drawn in, on the banner and the goal's head.

import { describe, expect, it } from "vitest"
import type { GoalPullDto, GoalStateDto } from "../api/types"
import { goalAsk, goalEnding, goalWords, pastWhen, pullLine } from "./goal"

const trak = (status: "live" | "landed" | "dropped") =>
  ({ id: "t", title: "t", mode: "smart", status }) as const

/** A goal in `state`, not paused and with nothing under it — all `goalAsk` reads beside the state. */
const goalIn = (state: GoalStateDto) => ({ state, paused: false, traks: [], subgoals: [] })

const watchingWith = (paused: boolean, traks: ReturnType<typeof trak>[]) =>
  goalAsk({ state: { _tag: "Watching" }, paused, traks, subgoals: [] })

const watching = (traks: ReturnType<typeof trak>[]) =>
  goalWords({ state: { _tag: "Watching" }, paused: false, traks, subgoals: [] })

const subgoal = (status: "live" | "done" | "dropped") => ({ id: "s", title: "s", status }) as const

describe("goalWords", () => {
  it("lets a pause speak for a goal that is not at a gate", () => {
    expect(
      goalWords({ state: { _tag: "Watching" }, paused: true, traks: [], subgoals: [] }).label,
    ).toBe("Paused")
    expect(
      goalWords({ state: { _tag: "Composing" }, paused: true, traks: [], subgoals: [] }).label,
    ).toBe("Paused")
  })

  it("keeps a gate's words while paused, since the gate is still owed", () => {
    const words = goalWords({
      state: { _tag: "AtGate", gate: "escalation" },
      paused: true,
      traks: [],
      subgoals: [],
    })
    expect(words).toEqual({ label: "Needs you", ink: "waiting" })
  })

  it("gives a composer turn the composer's ink, even with traks open", () => {
    const words = goalWords({
      state: { _tag: "Composing" },
      paused: false,
      file: "search",
      traks: [trak("live"), trak("live")],
      subgoals: [],
    })
    expect(words).toEqual({ label: "Composing", ink: "composer" })
  })

  it("names the traks while the goal waits on them, and counts the open ones", () => {
    // A trak parked at a gate is still `live`, so it counts like any other open trak.
    expect(watching([trak("live"), trak("live"), trak("landed")])).toEqual({
      label: "2 traks running",
      ink: "working",
    })
    expect(watching([trak("live"), trak("dropped")]).label).toBe("1 trak running")
  })

  it("calls a goal idle when it watches with no trak open and no pause", () => {
    expect(watching([trak("landed")])).toEqual({ label: "Idle", ink: "waiting" })
    expect(watching([])).toEqual({ label: "Idle", ink: "waiting" })
  })
})

describe("goalAsk", () => {
  it("asks at every gate and after a failed turn, and nowhere else", () => {
    expect(goalAsk(goalIn({ _tag: "AtGate", gate: "plan" }))).toBe("Approve the plan")
    expect(goalAsk(goalIn({ _tag: "Failed", reason: "lost" }))).toBeDefined()
    expect(goalAsk(goalIn({ _tag: "Composing" }))).toBeUndefined()
    expect(goalAsk(goalIn({ _tag: "Done" }))).toBeUndefined()
  })

  it("asks of an idle goal, and not of one paused or with a trak running", () => {
    expect(watchingWith(false, [trak("landed")])).toBe(
      "Nothing is running. Tell the composer what next",
    )
    expect(watchingWith(true, [])).toBeUndefined()
    expect(watchingWith(false, [trak("live")])).toBeUndefined()
  })
})

/** A goal watching over `traks` and `subgoals`. */
const parent = (traks: ReturnType<typeof trak>[], subgoals: ReturnType<typeof subgoal>[]) => ({
  ...goalIn({ _tag: "Watching" }),
  traks,
  subgoals,
})

describe("a goal with sub-goals", () => {
  it("waits on its sub-goals with no trak open, asking nothing", () => {
    const one = parent([trak("landed")], [subgoal("live"), subgoal("done")])
    expect(goalWords(one)).toEqual({ label: "1 sub-goal running", ink: "working" })
    expect(goalAsk(one)).toBeUndefined()
    const two = parent([], [subgoal("live"), subgoal("live")])
    expect(goalWords(two).label).toBe("2 sub-goals running")
  })

  it("keeps the traks' words with both open", () => {
    const both = parent([trak("live")], [subgoal("live"), subgoal("live")])
    expect(goalWords(both)).toEqual({ label: "1 trak running", ink: "working" })
    expect(goalAsk(both)).toBeUndefined()
  })

  it("is idle again once the last sub-goal is done or dropped", () => {
    for (const status of ["done", "dropped"] as const) {
      const over = parent([], [subgoal(status)])
      expect(goalWords(over)).toEqual({ label: "Idle", ink: "waiting" })
      expect(goalAsk(over)).toBe("Nothing is running. Tell the composer what next")
    }
  })
})

describe("a goal with no file yet", () => {
  it("is drafting while it composes, and asks for the file at its first gate", () => {
    expect(
      goalWords({ state: { _tag: "Composing" }, paused: false, traks: [], subgoals: [] }).label,
    ).toBe("Drafting")
    expect(
      goalWords({
        state: { _tag: "Composing" },
        paused: false,
        file: "search",
        traks: [],
        subgoals: [],
      }).label,
    ).toBe("Composing")
    expect(goalAsk(goalIn({ _tag: "AtGate", gate: "file" }))).toBe("Approve the goal file")
  })
})

describe("a goal at rest", () => {
  it("says how it ended, and nothing for a goal still going", () => {
    expect(goalEnding({ state: { _tag: "Done" }, done: "All landed.", traks: [] })).toBe(
      "All landed.",
    )
    const live = { id: "t", title: "t", mode: "smart", status: "live" } as const
    expect(goalEnding({ state: { _tag: "Dropped", reason: "enough" }, traks: [live] })).toContain(
      "1 of its traks still run",
    )
    expect(goalEnding({ state: { _tag: "Watching" }, traks: [] })).toBeUndefined()
  })

  it("names a time this week by weekday, and an older one by date", () => {
    const at = new Date(2026, 9, 20, 14, 2).getTime()
    expect(pastWhen(at, at + 1000)).toBe("Tue 14:02")
    expect(pastWhen(at, at + 10 * 86_400_000)).toBe("20 Oct")
  })
})

describe("a goal whose pull request stands", () => {
  type Read = NonNullable<GoalPullDto["read"]>
  const awaiting = (over: Partial<Read>, traks: ReturnType<typeof trak>[] = []) => ({
    ...goalIn({ _tag: "AwaitingMerge" }),
    traks,
    pull: {
      url: "https://github.com/o/r/pull/214",
      base: "main",
      fixing: ["t"],
      read: {
        number: 214,
        state: "open",
        merging: "clean",
        checks: "passed",
        isDraft: false,
        settled: true,
        ...over,
      },
    } satisfies GoalPullDto,
  })

  it.each<[string, Partial<Read>]>([
    ["Merge #214 into main", {}],
    ["#214 conflicts with main", { merging: "conflicting" }],
    ["#214 is behind main", { merging: "behind" }],
    ["A check failed on #214", { checks: "failed" }],
    ["A check on #214 waits for approval on GitHub", { checks: "pending", held: true }],
    ["#214 is still a draft", { isDraft: true }],
    ["#214 needs a review", { merging: "blocked", decision: "reviewRequired" }],
    ["GitHub will not merge #214", { merging: "blocked" }],
  ])("asks: %s", (ask, over) => {
    const goal = awaiting(over)
    expect(goalAsk(goal)).toBe(ask)
    expect(goalWords(goal)).toEqual({ label: "Awaiting merge", ink: "waiting" })
  })

  it("asks nothing while a trak fixes it or the checks run, and says which", () => {
    const fixing = awaiting({ checks: "failed" }, [trak("live")])
    expect(goalAsk(fixing)).toBeUndefined()
    expect(pullLine(fixing)).toBe("A trak is fixing a failing check")
    expect(goalWords(fixing).ink).toBe("working")
    const running = awaiting({ checks: "running" })
    expect(goalAsk(running)).toBeUndefined()
    expect(pullLine(running)).toBe("Checks are running on #214")
  })

  it("goes on awaiting the merge through a composer turn, in the composer's ink", () => {
    const goal = { ...awaiting({ merging: "conflicting" }), state: { _tag: "Composing" } as const }
    expect(goalWords(goal)).toEqual({ label: "Awaiting merge", ink: "composer" })
    expect(pullLine(goal)).toBe("The composer is looking at a conflict with main")
    expect(goalWords({ ...goal, paused: true }).label).toBe("Paused")
  })

  it("names the pull request closed without merging", () => {
    const goal = {
      ...awaiting({ state: "closed" }),
      state: { _tag: "AtGate", gate: "closed" } as const,
    }
    expect(goalAsk(goal)).toBe("Decide what happens to #214")
    expect(goalWords(goal).label).toBe("Closed, not merged")
  })
})
