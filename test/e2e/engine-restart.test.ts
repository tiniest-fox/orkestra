// An engine stopped and started again inside one process, over the whole set of layers an
// entry point runs, and as a value a host starts and stops: the turn the first left detached in its sandbox is rejoined by the
// second, though both have one pid and one start, and the second's sweep then leaves that
// drive alone.

import { Effect, Schedule } from "effect"
import { describe, expect, it } from "vitest"
import { SessionId } from "../../src/agent/types/session.js"
import { Drives } from "../../src/app/drive.js"
import { rejoinTurns } from "../../src/app/expiry-sweep.js"
import { engineLayers } from "../../src/app/layers.js"
import { reapStrays } from "../../src/app/server.js"
import { Events } from "../../src/workflow/domain/event.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { Runs } from "../../src/workflow/ports/runs.js"
import { emptyProject, probe, started } from "../support/in-process.js"
import { type AgentLog, scriptedAgent, type Turn } from "../support/scripted-agent.js"
import { testRepo } from "../support/vcs-fixture.js"

const ID = TrakId.make("left-running")
const EXEC = "exec-left-running"

/** A turn whose command runs on in its sandbox, answering nothing while the test watches. */
const detached = (label: string, reattach: string | undefined): Turn => ({
  label,
  when: (r) => r.reattach === reattach,
  reply: "",
  hangs: true,
  execId: EXEC,
  detached: true,
  announces: SessionId.make("00000000-0000-4000-8000-0000000000aa"),
})

/** Wait until `check` answers true. */
const eventually = <E, R>(check: Effect.Effect<boolean, E, R>) =>
  check.pipe(
    Effect.repeat({ until: (met) => met, schedule: Schedule.spaced("5 millis") }),
    Effect.timeout("10 seconds"),
    Effect.orDie,
  )

/** The first engine: a turn started, and the engine stopped once the record says it is detached. */
const startsATurn = Effect.gen(function* () {
  const runs = yield* Runs
  const born = yield* (yield* Drives).bear(ID, () => Events.trakCreated("A trak"))
  yield* eventually(Effect.map(runs.inFlight(ID), (turn) => turn?.rejoin === EXEC))
  return born
})

/** The second: the boot's reap and rejoin, then a sweep over the drive that started. */
const rejoins = (log: Effect.Effect<AgentLog>) =>
  Effect.gen(function* () {
    const runs = yield* Runs
    const held = yield* runs.holder(ID)
    const reaped = yield* reapStrays
    yield* rejoinTurns(reaped)
    yield* eventually(Effect.map(log, ({ matched }) => matched.length > 0))
    return {
      held,
      reaped: reaped.map((r) => r._tag),
      swept: yield* runs.reap(),
      driving: yield* (yield* Drives).driving(ID),
      holder: (yield* runs.holder(ID))?.pid,
      matched: (yield* log).matched,
    }
  })

const stoppedAndStarted = Effect.gen(function* () {
  const repo = yield* testRepo
  const first = yield* scriptedAgent([detached("started", undefined)])
  const born = yield* Effect.scoped(
    Effect.provide(startsATurn, engineLayers(repo, { scripted: first.layer })),
  )
  const second = yield* scriptedAgent([detached("rejoined", EXEC)])
  const seen = yield* Effect.scoped(
    Effect.provide(rejoins(second.log), engineLayers(repo, { scripted: second.layer })),
  )
  return { born, ...seen }
})

describe("an engine started again in the process it was stopped in", () => {
  it("rejoins the turn the stopped one left detached, and never reaps its own drive of it", async () => {
    expect(await Effect.runPromise(Effect.scoped(stoppedAndStarted))).toEqual({
      born: "born",
      held: undefined,
      reaped: ["AlreadyGone", "Rejoining"],
      swept: [],
      driving: true,
      holder: process.pid,
      matched: ["rejoined"],
    })
  }, 20_000)
  it("does so when a host stopped and started it as a value, by the boot alone", async () => {
    const project = emptyProject("rejoins")
    const first = await Effect.runPromise(scriptedAgent([detached("started", undefined)]))
    const one = await started({
      project,
      seams: () => ({ provider: () => first.layer }),
      routes: probe(startsATurn),
    })
    expect(await one.get("/api/probe")).toBe("born")
    await one.handle.stop()

    const second = await Effect.runPromise(scriptedAgent([detached("rejoined", EXEC)]))
    const two = await started({
      project,
      seams: () => ({ provider: () => second.layer }),
      routes: probe(
        Effect.gen(function* () {
          yield* eventually(Effect.map(second.log, ({ matched }) => matched.length > 0))
          const runs = yield* Runs
          return {
            swept: yield* runs.reap(),
            driving: yield* (yield* Drives).driving(ID),
            holder: (yield* runs.holder(ID))?.pid,
            matched: (yield* second.log).matched,
          }
        }),
      ),
    })
    const seen = await two.get("/api/probe")
    await two.handle.stop()
    expect(seen).toEqual({
      swept: [],
      driving: true,
      holder: process.pid,
      matched: ["rejoined"],
    })
    expect(two.lines.join("\n")).toContain(`exec ${EXEC} left detached in its sandbox — rejoining`)
  }, 20_000)
})
