// Tier 1: how the goal's log and its composer's transcript become one thread.

import { describe, expect, it } from "vitest"
import type { GoalEventDto, TranscriptEntryDto } from "../../api/types"
import { makeGoal } from "../../fixtures"
import { asksNow, planChange, threadOf, type GateMoveDto } from "./thread"
import { lineWords } from "./words"

const opened: GoalEventDto = {
  _tag: "TrakOpened",
  at: 20,
  call: "toolu_1",
  trak: "t1",
  title: "Index the logs",
  mode: "auto",
}
const call = (id: string, at: number): TranscriptEntryDto => ({
  _tag: "Tool",
  name: "mcp_tool_call",
  kind: "Mcp",
  detail: "orkestra-goal/open_trak",
  call: id,
  at,
})
const read = (at: number): TranscriptEntryDto => ({
  _tag: "Tool",
  name: "Read",
  kind: "Read",
  detail: "src/a.ts",
  at,
})

describe("threadOf", () => {
  it("draws a call the goal recorded as its move, splitting the work around it", () => {
    const thread = threadOf([opened], [read(10), call("toolu_1", 21), read(30)])
    expect(thread.map((i) => i._tag)).toEqual(["Work", "Move", "Work"])
    const move = thread[1]
    expect(move?._tag === "Move" && move.call?.detail).toBe("orkestra-goal/open_trak")
  })

  it("leaves a call the engine refused as an ordinary call in its run", () => {
    // No event carries this id: the open was refused, so nothing was recorded for it.
    const thread = threadOf([], [read(10), call("toolu_9", 11)])
    expect(thread).toEqual([{ _tag: "Work", entries: [read(10), call("toolu_9", 11)] }])
  })

  it("places the goal's own lines by when they happened", () => {
    const woke: GoalEventDto = { _tag: "TrakWoke", at: 15, trak: "t1", kind: "landed" }
    const thread = threadOf([woke], [read(10), read(20)])
    expect(thread.map((i) => i._tag)).toEqual(["Work", "Line", "Work"])
  })

  it("draws a move no transcript line answers where its log line falls", () => {
    const thread = threadOf([opened], [read(10), read(30)])
    expect(thread.map((i) => i._tag)).toEqual(["Work", "Move", "Work"])
    const move = thread[1]
    expect(move?._tag === "Move" && move.call).toBeUndefined()
  })

  it("draws nothing for a turn's ending", () => {
    expect(threadOf([{ _tag: "GoalTurnEnded", at: 5 }], [])).toEqual([])
  })
})

describe("planChange", () => {
  it("names what a replan added and dropped against the plan before it", () => {
    const plan: GoalEventDto = {
      _tag: "PlanProposed",
      call: "c1",
      traks: [
        { title: "A", description: "a", mode: "auto" },
        { title: "B", description: "b", mode: "smart" },
      ],
    }
    const replan = {
      _tag: "Replanned",
      call: "c2",
      why: "B is covered",
      traks: [
        { title: "A", description: "a", mode: "auto" },
        { title: "C", description: "c", mode: "auto" },
      ],
    } as const
    const change = planChange([plan, replan], replan)
    expect(change.added.map((t) => t.title)).toEqual(["C"])
    expect(change.dropped.map((t) => t.title)).toEqual(["B"])
  })
})

const ask = (n: string): GateMoveDto => ({
  _tag: "Escalated",
  call: n,
  questions: [{ question: "Drop the test?", options: [{ label: "Yes" }] }],
})

describe("asksNow", () => {
  it("is the newest escalation, and only at the escalation gate", () => {
    const first = ask("c1")
    const second = ask("c2")
    const at = { state: { _tag: "AtGate", gate: "escalation" } } as const
    expect(asksNow(at, [first, second], second)).toBe(true)
    expect(asksNow(at, [first, second], first)).toBe(false)
    expect(asksNow({ state: { _tag: "Watching" } }, [first, second], second)).toBe(false)
    // An earlier question is a record while the goal waits on its owner for something else.
    const owner = { state: { _tag: "AtGate", gate: "owner" } } as const
    expect(asksNow(owner, [first, second, { _tag: "OwnerAsked" }], second)).toBe(false)
  })
})

describe("lineWords", () => {
  const shot = {
    name: "shot.png",
    type: "image/png",
    size: 10,
    path: ".orkestra/.attachments/0a1b2c3d-shot.png",
  }

  it("reads a chat's files off its action, and an opening sentence's off the event", () => {
    const chat: GoalEventDto = {
      _tag: "GoalActed",
      at: 1,
      action: { _tag: "Chat", message: "look", attachments: [shot] },
    }
    const asked: GoalEventDto = { _tag: "GoalAsked", at: 0, asked: "fix it", attachments: [shot] }
    expect(lineWords(chat, makeGoal(), [])).toEqual({
      _tag: "Said",
      voices: [{ text: "look", writer: {} }],
      attachments: [shot],
    })
    expect(lineWords(asked, makeGoal(), [])).toEqual({
      _tag: "Said",
      voices: [{ text: "fix it", writer: {} }],
      attachments: [shot],
    })
  })

  it("says what blocked the goal's pull request, naming the checks GitHub named", () => {
    const checks: GoalEventDto = { _tag: "GoalPullBlocked", kind: "checks", failed: ["lint"] }
    expect(lineWords(checks, makeGoal(), [])).toMatchObject({
      text: "Checks failed on the goal's pull request — lint. The composer was told",
    })
    const conflict: GoalEventDto = { _tag: "GoalPullBlocked", kind: "conflict" }
    expect(lineWords(conflict, makeGoal(), [])).toMatchObject({
      text: "The goal's pull request conflicts with its base. The composer was told",
    })
  })

  it("splits a chat by its voices once one names a writer, and names the presser otherwise", () => {
    const voiced: GoalEventDto = {
      _tag: "GoalActed",
      by: "gh:2",
      action: {
        _tag: "Chat",
        message: "one\n\ntwo",
        voices: [
          { message: "one", by: "gh:1" },
          { message: "two", by: "gh:2" },
        ],
      },
    }
    const pressed: GoalEventDto = {
      _tag: "GoalActed",
      by: "gh:2",
      action: { _tag: "Chat", message: "hi" },
    }
    expect(lineWords(voiced, makeGoal(), [])).toEqual({
      _tag: "Said",
      voices: [
        { text: "one", writer: { by: "gh:1" } },
        { text: "two", writer: { by: "gh:2" } },
      ],
      attachments: [],
    })
    expect(lineWords(pressed, makeGoal(), [])).toEqual({
      _tag: "Said",
      voices: [{ text: "hi", writer: { by: "gh:2" } }],
      attachments: [],
    })
  })
})
