// Tier 1: the mark inside the goal banner's ring, off the goal's state.

import { describe, expect, it } from "vitest"
import { ringMark } from "./ringMark"

const trak = (status: "live" | "landed" | "dropped") =>
  ({ id: "t", title: "t", mode: "smart", status }) as const

const subgoal = (status: "live" | "done") => ({ id: "s", title: "s", status }) as const

describe("ringMark", () => {
  it("turns for a composer turn, even with traks open, and stops for a pause", () => {
    expect(ringMark({ state: { _tag: "Composing" }, paused: false, traks: [], subgoals: [] })).toBe(
      "spin",
    )
    expect(
      ringMark({
        state: { _tag: "Composing" },
        paused: false,
        traks: [trak("live")],
        subgoals: [],
      }),
    ).toBe("spin")
    expect(ringMark({ state: { _tag: "Watching" }, paused: true, traks: [], subgoals: [] })).toBe(
      "pause",
    )
  })

  it("holds still around the open-trak count while the goal waits on its traks", () => {
    const traks = [trak("live"), trak("live"), trak("landed"), trak("dropped")]
    expect(ringMark({ state: { _tag: "Watching" }, paused: false, traks, subgoals: [] })).toEqual({
      open: 2,
    })
    expect(
      ringMark({ state: { _tag: "Watching" }, paused: false, traks: [], subgoals: [] }),
    ).toEqual({
      open: 0,
    })
  })

  it("counts live sub-goals only where no trak is open, as the words do", () => {
    const subgoals = [subgoal("live"), subgoal("live"), subgoal("done")]
    const watching = { state: { _tag: "Watching" }, paused: false } as const
    expect(ringMark({ ...watching, traks: [trak("landed")], subgoals })).toEqual({ open: 2 })
    expect(ringMark({ ...watching, traks: [trak("live")], subgoals })).toEqual({ open: 1 })
    expect(ringMark({ ...watching, traks: [], subgoals: [subgoal("done")] })).toEqual({ open: 0 })
  })

  it("keeps the eye at a gate while paused, since the gate is still owed", () => {
    expect(
      ringMark({ state: { _tag: "AtGate", gate: "plan" }, paused: true, traks: [], subgoals: [] }),
    ).toBe("eye")
  })

  it("says how a goal ended, or that its turn failed", () => {
    expect(ringMark({ state: { _tag: "Done" }, paused: false, traks: [], subgoals: [] })).toBe(
      "done",
    )
    expect(
      ringMark({
        state: { _tag: "Dropped", reason: "no longer wanted" },
        paused: false,
        traks: [],
        subgoals: [],
      }),
    ).toBe("dropped")
    expect(
      ringMark({
        state: { _tag: "Failed", reason: "lost" },
        paused: false,
        traks: [],
        subgoals: [],
      }),
    ).toBe("fail")
  })

  it("turns while GitHub decides, counts a trak on the fix, and shows the eye once owed", () => {
    const read = { number: 214, state: "open", merging: "clean", isDraft: false } as const
    const awaiting = { state: { _tag: "AwaitingMerge" }, paused: false, subgoals: [] } as const
    const pull = { url: "https://github.com/o/r/pull/214", base: "main", fixing: [] } as const
    const running = { ...pull, read: { ...read, checks: "running" } } as const
    const green = { ...pull, read: { ...read, checks: "passed", settled: true } } as const
    const conflict = {
      ...pull,
      read: { ...read, merging: "conflicting", checks: "none" },
      fixing: ["t"],
    } as const
    expect(ringMark({ ...awaiting, traks: [], pull: running })).toBe("spin")
    expect(ringMark({ ...awaiting, traks: [], pull: running, paused: true })).toBe("pause")
    expect(ringMark({ ...awaiting, traks: [], pull: green, paused: true })).toBe("eye")
    expect(ringMark({ ...awaiting, traks: [trak("live")], pull: conflict })).toEqual({ open: 1 })
    expect(ringMark({ ...awaiting, traks: [trak("landed")], pull: conflict })).toBe("eye")
  })
})
