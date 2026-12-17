/**
 * Tier 1: which compose entry each composer turn and ending ran for, when every composer
 * turn on the trak shares one session.
 */

import { describe, expect, it } from "vitest"
import type { EventDto } from "../../../api/types"
import {
  makeComposeEntry,
  makeComposerReturned,
  makePlan,
  makeSession,
  makeSpawned,
  makeTool,
  makeTurnFailed,
} from "../../../fixtures"
import { splitTurns } from "../turns/turns"
import { composeRuns, composerEntries } from "./composeRuns"
import { oneSessionLog, oneSessionPlan, oneSessionTranscript, toolsOf } from "./oneSession.fixtures"

const runsOf = (
  log: readonly EventDto[],
  plan = oneSessionPlan,
  transcript = oneSessionTranscript,
) => composeRuns(splitTurns(transcript, log), log, plan, composerEntries(log, plan))

/** One compose turn on the shared session, every line stamped with its entry's `position`. */
const stamped = (pid: number, at: number, position: number, tool: string) => [
  makeSpawned({ pid, position, at }),
  makeSession({ id: "s-composer", position, at }),
  makeTool({ name: tool, position, at: at + 1 }),
]

describe("composeRuns", () => {
  it("hands each compose entry its own turns, though all three share one session", () => {
    const runs = runsOf(oneSessionLog)
    expect([...runs.keys()].toSorted((a, b) => a - b)).toEqual([0, 2, 4])
    expect(toolsOf(runs.get(0)?.turns ?? [])).toEqual(["first"])
    expect(toolsOf(runs.get(2)?.turns ?? [])).toEqual(["reconsult-failed", "reconsult"])
    expect(toolsOf(runs.get(4)?.turns ?? [])).toEqual(["rework"])
  })

  it("puts a failed turn's ending on the entry its retry landed", () => {
    // The `TurnFailed` names no entry; the return after it does, for the same ask.
    expect(runsOf(oneSessionLog).get(2)?.ends).toEqual([2, 3])
  })

  it("lands an entry on a plan or a finish, never on questions alone", () => {
    const asked = makeComposerReturned({
      sessionId: "s-composer",
      entry: 4,
      output: { type: "questions", questions: [{ question: "which?", options: [] }] },
    })
    const runs = runsOf([...oneSessionLog.slice(0, 5), asked])
    expect(runs.get(2)?.landed).toBe(true)
    expect(runs.get(4)?.landed).toBe(false)
    const done = makeComposerReturned({
      sessionId: "s-composer",
      entry: 4,
      output: { type: "finished", reason: "already done" },
    })
    expect(runsOf([...oneSessionLog.slice(0, 5), done]).get(4)?.landed).toBe(true)
  })

  it("gives a turn no return has answered yet to the entry the plan says is composing", () => {
    // A chat at the reworked plan's gate, running now: no ending, so `composing` places it.
    const chatting = [
      ...oneSessionTranscript,
      makeSpawned({ pid: 7, position: "composer", at: 700 }),
      makeTool({ name: "chat", position: "composer", at: 701 }),
    ]
    const runs = runsOf(oneSessionLog, { ...oneSessionPlan, composing: 4 }, chatting)
    expect(toolsOf(runs.get(4)?.turns ?? [])).toEqual(["rework", "chat"])
  })

  it("gives a failure nothing has answered to the entry the plan says is composing", () => {
    const failed = makeTurnFailed({ sessionId: "s-composer", at: 650 })
    const runs = runsOf([...oneSessionLog.slice(0, 5), failed], {
      ...oneSessionPlan,
      composing: 4,
    })
    expect(runs.get(4)?.ends).toEqual([5])
  })

  it("reads a log written before `entry`, one session per compose entry, by landing order", () => {
    const plan = makePlan({ steps: [makeComposeEntry(), makeComposeEntry()] })
    const log = [
      makeComposerReturned({ sessionId: "s-a" }),
      makeTurnFailed({ sessionId: "s-b" }),
      makeComposerReturned({ sessionId: "s-c" }),
    ]
    const transcript = [
      makeSpawned({ pid: 1, position: "composer" }),
      makeSession({ id: "s-a", position: "composer" }),
      makeSpawned({ pid: 2, position: "composer" }),
      makeSession({ id: "s-b", position: "composer" }),
      makeSpawned({ pid: 3, position: "composer" }),
      makeSession({ id: "s-c", position: "composer" }),
    ]
    const runs = runsOf(log, plan, transcript)
    expect(runs.get(0)?.turns.map((t) => t.session)).toEqual(["s-a"])
    // The run a recompose sent back is folded into the one that answered the same ask.
    expect(runs.get(1)?.turns.map((t) => t.session)).toEqual(["s-b", "s-c"])
    expect(runs.get(1)?.ends).toEqual([1, 2])
  })

  it("places a compose turn stamped with its entry's position by that stamp", () => {
    const transcript = [
      ...stamped(1, 10, 0, "first"),
      makeSpawned({ pid: 2, position: 1, at: 150 }),
      makeTool({ name: "build", position: 1, at: 151 }),
      ...stamped(3, 350, 2, "reconsult"),
      ...stamped(4, 550, 4, "rework"),
    ]
    const runs = runsOf(oneSessionLog, oneSessionPlan, transcript)
    expect(toolsOf(runs.get(0)?.turns ?? [])).toEqual(["first"])
    expect(toolsOf(runs.get(2)?.turns ?? [])).toEqual(["reconsult"])
    expect(toolsOf(runs.get(4)?.turns ?? [])).toEqual(["rework"])
    // A step's turn is its own row's, never a run's.
    expect(toolsOf([...runs.values()].flatMap((r) => r.turns))).not.toContain("build")
  })
})
