import type { GoalDto } from "@orkestra/shared/dto/goals"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { watchEngine } from "./watch.js"

// The pause before a reconnect, skipped: fake timers do not reach this module.
vi.mock("node:timers/promises", () => ({ setTimeout: () => Promise.resolve() }))

/** Longer than the watch gathers frames for before it reads a list. */
const GATHERED_MS = 1000

const goal = (id: string): GoalDto => ({
  id,
  limits: {},
  state: { _tag: "Watching" },
  paused: false,
  running: false,
  offers: ["Chat"],
  plan: [],
  subgoalPlan: [],
  traks: [],
  subgoals: [],
  landed: 0,
  planned: 0,
  messages: [],
  dismissed: false,
})

const json = (body: unknown): Response => new Response(JSON.stringify(body))

/** Past every list read the frames so far have asked for. */
const settled = () => vi.advanceTimersByTimeAsync(GATHERED_MS)

/** An engine answering its two lists and its stream, and a watch on it. */
const watched = () => {
  const reads = { traks: 0, goals: 0 }
  const answers = { goals: (): Response => json({ goals: [goal("g1")] }) }
  const streams: ReadableStreamDefaultController<Uint8Array>[] = []
  vi.stubGlobal("fetch", (url: string): Promise<Response> => {
    const { pathname } = new URL(url)
    if (pathname === "/api/stream") {
      return Promise.resolve(
        new Response(new ReadableStream<Uint8Array>({ start: (body) => void streams.push(body) })),
      )
    }
    if (pathname === "/api/goals") {
      reads.goals += 1
      return Promise.resolve(answers.goals())
    }
    reads.traks += 1
    return Promise.resolve(json({ traks: [], archived: 0 }))
  })
  const heard = { traks: 0, goals: new Array<readonly string[]>(), log: new Array<string>() }
  const stop = watchEngine(
    { root: "/nowhere", port: 1, url: "http://127.0.0.1:1/", child: undefined, token: undefined },
    {
      notify: () => undefined,
      refused: () => undefined,
      listed: () => {
        heard.traks += 1
      },
      goalsListed: (goals) => heard.goals.push(goals.map((g) => g.id)),
      log: (line) => heard.log.push(line),
    },
  )
  return {
    answers,
    heard,
    stop,
    /** Forget the reads so far, so a test counts only what its own frames cause. */
    connected: async () => {
      await settled()
      reads.traks = 0
      reads.goals = 0
      heard.traks = 0
      heard.goals.length = 0
      heard.log.length = 0
    },
    reads,
    send: (...frames: readonly unknown[]) => {
      const text = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("")
      streams.at(-1)?.enqueue(new TextEncoder().encode(text))
    },
    drop: () => streams.at(-1)?.close(),
  }
}

const GOAL = { _tag: "Goal", goal: "g1" }
const REMOVED = { _tag: "Removed", trak: "t1" }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("the goal list a watch hands on", () => {
  it("comes on the first connection and on every one after a drop", async () => {
    const w = watched()
    await settled()
    expect(w.heard.goals).toEqual([["g1"]])
    w.drop()
    await settled()
    expect(w.heard.goals).toEqual([["g1"], ["g1"]])
    w.stop()
  })

  it("is read once for a burst of goal frames, and the trak list is not", async () => {
    const w = watched()
    await w.connected()
    w.answers.goals = () => json({ goals: [goal("g2"), goal("g1")] })
    w.send(GOAL, GOAL, GOAL)
    w.send(GOAL)
    await settled()
    expect(w.heard.goals).toEqual([["g2", "g1"]])
    expect(w.reads).toEqual({ traks: 0, goals: 1 })
    w.stop()
  })

  it("is left alone by a trak's frame, which reads the trak list", async () => {
    const w = watched()
    await w.connected()
    w.send(REMOVED)
    await settled()
    expect(w.reads).toEqual({ traks: 1, goals: 0 })
    expect(w.heard.traks).toBe(1)
    w.stop()
  })

  it("is read with the trak list after a Resync", async () => {
    const w = watched()
    await w.connected()
    w.send({ _tag: "Resync" })
    await settled()
    expect(w.heard.goals).toEqual([["g1"]])
    expect(w.heard.traks).toBe(1)
    w.stop()
  })

  it.each([
    ["the engine fails the read", () => new Response("", { status: 500 }), 0],
    ["this build cannot read it", () => json({ goals: [{ id: 1 }] }), 1],
  ])("is not handed on when %s, and the trak list still is", async (_, answer, logged) => {
    const w = watched()
    await w.connected()
    w.answers.goals = answer
    w.send(GOAL, REMOVED)
    await settled()
    expect(w.reads.goals).toBe(1)
    expect(w.heard.goals).toEqual([])
    expect(w.heard.traks).toBe(1)
    expect(w.heard.log).toHaveLength(logged)
    w.stop()
  })

  it("is not read for a frame that came just before the watch stopped", async () => {
    const w = watched()
    await w.connected()
    w.send(GOAL)
    // Long enough for the frame to arrive, and shorter than frames are gathered for.
    await vi.advanceTimersByTimeAsync(10)
    expect(vi.getTimerCount()).toBe(1)
    w.stop()
    await settled()
    expect(w.reads.goals).toBe(0)
  })
})
