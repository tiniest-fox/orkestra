// Which agent turns wait for the host's update at boot — a step's, a composer's, its
// conversation's and a goal's — and that a person ends one that waits as they end any other.
//
// Two boots of the real engine: the first leaves traks at their gates and a goal owed a turn,
// and the second is the one held.

import { Effect } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import {
  awake,
  type BootedEngine,
  type BootProject,
  bootProject,
  created,
  engines,
  gate,
  reaches,
  stateOf,
  until,
} from "../support/booted-engine.js"
import { composer, step } from "../support/flow.js"
import { hangsOn, onPrompt, reply } from "../support/scripted-agent.js"

const { boot, stopAll } = engines()
afterEach(stopAll)

const GOAL = /# A goal, asked for in a sentence/

/** Two traks at the plan gate and a goal whose turn its engine's end cut off. */
const leftBehind = async (p: BootProject) => {
  const engine = await boot(p, {
    turns: [composer("probe"), composer("probe"), hangsOn(GOAL, "goal hangs")],
  })
  const stepping = await created(await engine.post("/api/traks", { description: "One." }))
  const composing = await created(await engine.post("/api/traks", { description: "Two." }))
  const goal = await created(await engine.post("/api/goals", { asked: "Ship.", modes: ["manual"] }))
  await reaches(engine, stepping, "AwaitingProposal")
  await reaches(engine, composing, "AwaitingProposal")
  await until("the goal's turn started", async () =>
    (await engine.agent()).matched.includes("goal hangs"),
  )
  await engine.stop()
  return { stepping, composing, goal }
}

/** Approve the plan on the table, so the step's turn is the next thing the trak owes. */
const approved = async (engine: BootedEngine, id: string) => {
  const { gate: at } = await stateOf(engine, id)
  const answer = await engine.post(`/api/traks/${id}/act`, { action: "approve", gate: at })
  expect(answer.status).toBe(202)
  await reaches(engine, id, "AgentWorking")
}

describe("a fresh agent turn", () => {
  it("of a step, a composer, its conversation or a goal the boot started waits for the update", async () => {
    const p = bootProject()
    const left = await leftBehind(p)
    const { update, finish } = gate()
    const engine = await boot(p, {
      turns: [
        step(1, "probe", reply.artifact("seen")),
        onPrompt(/Cut it smaller/, reply.prose("Cut."), "composer"),
        onPrompt(/Cover the config too/, reply.prose("Noted."), "conversation"),
        onPrompt(GOAL, reply.prose("Drafting."), "goal"),
      ],
      update,
    })
    await approved(engine, left.stepping)
    const said = { action: "compose", message: "Cover the config too" }
    expect((await engine.post(`/api/traks/${left.stepping}/act`, said)).status).toBe(202)
    const cut = { action: "compose", message: "Cut it smaller" }
    expect((await engine.post(`/api/traks/${left.composing}/act`, cut)).status).toBe(202)
    await reaches(engine, left.composing, "Composing")
    await until("the goal's turn waits", async () => (await awake(engine)).includes("goal"))
    expect((await engine.agent()).requests).toEqual([])
    finish()
    const ran = ["composer", "conversation", "goal", "step:1-probe"]
    await until("all four ran", async () => (await engine.agent()).matched.length >= ran.length)
    expect([...(await engine.agent()).matched].sort()).toEqual(ran)
  })

  it("is stopped, and a goal with one is dropped, before the update ends", async () => {
    const p = bootProject()
    const left = await leftBehind(p)
    const engine = await boot(p, { update: () => Effect.never })
    await approved(engine, left.stepping)
    expect((await engine.post(`/api/traks/${left.stepping}/stop`)).status).toBe(202)
    await reaches(engine, left.stepping, "AwaitingHuman")
    await until("the goal's turn waits", async () => (await awake(engine)).includes("goal"))
    const dropped = await engine.post(`/api/goals/${left.goal}/drop`, { reason: "Not now." })
    expect(dropped.ok).toBe(true)
    expect(await (await engine.get(`/api/goals/${left.goal}`)).text()).toContain("Not now.")
    expect(await awake(engine)).not.toContain("goal")
    // And a trak whose checkout was never made is archived where it waits.
    const fresh = await created(
      await engine.post("/api/traks", { description: "Look.", agent: "probe" }),
    )
    const archived = await engine.post(`/api/traks/${fresh}/abandon`, { reason: "Not now." })
    expect(archived.status).toBe(202)
    await reaches(engine, fresh, "Abandoned")
    expect((await engine.agent()).requests).toEqual([])
    expect(await awake(engine)).toContain("boot")
  })
})
