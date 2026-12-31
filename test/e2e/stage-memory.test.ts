// The process's memory before and after each stage of preparing a turn: what one stage's
// entry holds, which stages a turn lists, and that none of it reaches the trak's log or the
// turn. The figures are a script's, each reading one more than the last, so a test can say
// which reading an entry holds. A turn resumed in a sandbox is `session-copy-in.test.ts`'s.

import * as HttpRouter from "@effect/platform/HttpRouter"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import { Deferred, Effect, Exit, Fiber, Layer, Ref, Schedule, Struct } from "effect"
import { describe, expect, it } from "vitest"
import { ChangesMemory } from "../../src/app/changes-memory.js"
import { Details } from "../../src/app/details.js"
import { engineLayers } from "../../src/app/layers.js"
import type { EngineEntry } from "../../src/app/serve-engine.js"
import { stageMemoryLayer } from "../../src/vcs/adapters/stage-memory-process.js"
import { Preparation, timed } from "../../src/vcs/ports/preparation.js"
import { measured, type MemoryReading, StageMemory } from "../../src/vcs/ports/stage-memory.js"
import { PreparingPhase, type StageTime } from "../../src/vcs/types/preparing.js"
import { PubSubFeedLayer } from "../../src/workflow/adapters/feed-pubsub.js"
import { MemoryPreparationLayer } from "../../src/workflow/adapters/preparation-memory.js"
import type { TrakId } from "../../src/workflow/domain/trak.js"
import { Store } from "../../src/workflow/ports/store.js"
import { composer, runFlow, step } from "../support/flow.js"
import { serving } from "../support/http.js"
import { act, create, createAndStart, human } from "../support/scenario.js"
import { reply, scriptedAgent } from "../support/scripted-agent.js"
import { testRepo } from "../support/vcs-fixture.js"

/** A `StageMemory` whose nth reading is `{ rss: n }`. */
const counting = () => {
  let taken = 0
  return stageMemoryLayer(() => {
    taken += 1
    return { rss: taken }
  })
}

const throwing = () =>
  stageMemoryLayer((): MemoryReading => {
    throw new Error("no figures today")
  })

const aNumber: unknown = expect.any(Number)

const recent = Effect.flatMap(StageMemory, (memory) => memory.recent)
const named = Effect.map(recent, (all) => all.map((s) => `${s.stage} ${s.outcome}`))

/** `body` over a scripted `StageMemory`, and the preparations built over it. */
const over = <A, E>(body: Effect.Effect<A, E, StageMemory | Preparation>) => {
  const memory = counting()
  return Effect.runPromise(
    body.pipe(
      Effect.provide(
        MemoryPreparationLayer.pipe(Layer.provide(PubSubFeedLayer), Layer.provideMerge(memory)),
      ),
    ),
  )
}

describe("one stage", () => {
  it("is one entry, with a reading from its start and one from its end", async () => {
    const all = await over(Effect.zipRight(measured("t1", "Clone", Effect.void), recent))
    expect(all).toEqual([
      {
        seq: 1,
        trak: "t1",
        stage: "Clone",
        startedAt: aNumber,
        ms: aNumber,
        outcome: "done",
        before: { rss: 1 },
        after: { rss: 2 },
      },
    ])
  })

  it("that fails or is interrupted is an entry saying so, and ends as it would have", async () => {
    const { exits, all } = await over(
      Effect.gen(function* () {
        const failed = yield* Effect.exit(measured("t1", "Push", Effect.fail("refused")))
        const started = yield* Deferred.make<void>()
        const held = Effect.zipRight(Deferred.succeed(started, undefined), Effect.never)
        const fiber = yield* Effect.fork(measured("t1", "Clone", held))
        yield* Deferred.await(started)
        return { exits: [failed, yield* Fiber.interrupt(fiber)], all: yield* recent }
      }),
    )
    expect(exits[0]).toEqual(Exit.fail("refused"))
    expect(exits[1]).toSatisfy(Exit.isInterrupted)
    expect(all).toMatchObject([
      { stage: "Push", outcome: "failed", before: { rss: 1 }, after: { rss: 2 } },
      { stage: "Clone", outcome: "interrupted", before: { rss: 3 }, after: { rss: 4 } },
    ])
  })

  it("is dropped once a few hundred newer ones ended, and the numbers go on rising", async () => {
    const all = await over(
      Effect.zipRight(
        Effect.forEach(Array.from({ length: 700 }), () => measured("t1", "Clone", Effect.void)),
        recent,
      ),
    )
    expect(all).toHaveLength(300)
    expect(all.map((s) => s.seq)).toEqual(Array.from({ length: 300 }, (_, i) => 401 + i))
  })
})

describe("the stages of a preparation", () => {
  it("are every phase entered, a copy once whatever it counts, and none only reported", async () => {
    const { all, readings } = await over(
      Effect.gen(function* () {
        const preparation = yield* Preparation
        yield* Effect.scoped(
          Effect.gen(function* () {
            const move = yield* preparation.enter("t1", PreparingPhase.Resuming())
            yield* move(PreparingPhase.Copying({ sent: 0, total: 2 }))
            yield* move(PreparingPhase.Copying({ sent: 1, total: 2 }))
            yield* move(PreparingPhase.Copying({ sent: 2, total: 2 }))
          }),
        )
        yield* Effect.exit(
          Effect.scoped(
            Effect.zipRight(
              preparation.enter("t1", PreparingPhase.SetupBeside()),
              Effect.fail("gone"),
            ),
          ),
        )
        yield* preparation.stageEnded("t1", { stage: "fork", verb: "create", ms: 2100 })
        return { all: yield* recent, readings: yield* (yield* StageMemory).now }
      }),
    )
    expect(all).toMatchObject([
      { stage: "Resuming", outcome: "done" },
      { stage: "Copying", outcome: "done" },
      { stage: "SetupBeside", outcome: "failed" },
    ])
    // Two readings a stage, and this one.
    expect(readings).toEqual({ rss: 7 })
  })

  it("include what `timed` measures, whose time is handed on as it is with no such service", async () => {
    const told: StageTime[] = []
    const record = (_trak: string, stage: StageTime) => Effect.sync(() => void told.push(stage))
    const work = Effect.exit(timed(record, "t1", "HostGit", Effect.fail("refused")))
    expect(await over(Effect.zipRight(work, named))).toEqual(["HostGit failed"])
    await Effect.runPromise(work)
    const one = { stage: "HostGit", ms: aNumber, failed: true }
    expect(told).toEqual([one, one])
  })
})

/** The trak's log without the times it was written at. */
const logOf = (id: TrakId) =>
  Effect.map(
    Effect.flatMap(Store, (store) => store.events(id)),
    (events) => events.map((e) => Struct.omit(e, "at")),
  )

/** Where a step's turn left its trak, and the log, each run's own project folder named alike. */
const ended = async (memory: Layer.Layer<StageMemory> | undefined): Promise<unknown> => {
  const seen = Effect.runSync(Ref.make(""))
  const turns = [composer("work"), step(1, "work", reply.artifact("v1"))]
  await runFlow(turns, (id, _agent, _checks, repoDir) => {
    const flow = Effect.gen(function* () {
      const { state } = yield* createAndStart(id, "Add a --json flag")
      const text = JSON.stringify({ state, log: yield* logOf(id) })
      yield* Ref.set(seen, text.replaceAll(repoDir, "/project"))
    })
    return memory === undefined ? flow : Effect.provide(flow, memory)
  })
  return JSON.parse(Effect.runSync(Ref.get(seen)))
}

const TURN = ["MakingReady done", "BuildingRequest done", "PreparingTurn done"]

describe("a turn on a checkout that already exists", () => {
  it("lists its whole preparation before the agent's turn ends", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    const held = {
      ...step(1, "work", reply.artifact("v1")),
      hears: true,
      until: Deferred.await(release),
    }
    await runFlow([composer("work"), held], (id) =>
      Effect.gen(function* () {
        yield* create(id, "Add a --json flag")
        const planned = (yield* recent).length
        expect((yield* named).slice(-3)).toEqual(TURN)

        const turn = yield* Effect.fork(act(id, 0, human.approve()))
        yield* named.pipe(
          Effect.repeat({
            until: (all) => all.length >= planned + 3,
            schedule: Schedule.spaced("1 millis"),
          }),
          Effect.timeout("20 seconds"),
          Effect.orDie,
        )
        expect((yield* named).slice(planned)).toEqual(TURN)
        const [ready, , whole] = (yield* recent).slice(planned)
        // Begun before the first stage it holds, by its reading and by its time.
        expect(whole?.before.rss).toBe((ready?.before.rss ?? 0) - 1)
        expect(whole?.startedAt).toBeLessThanOrEqual(ready?.startedAt ?? 0)
        expect(yield* logOf(id)).not.toContainEqual(
          expect.objectContaining({ _tag: "AgentReturned" }),
        )

        yield* Deferred.succeed(release, undefined)
        yield* Fiber.join(turn)
        // The turn's ending adds nothing.
        expect((yield* named).slice(planned)).toEqual(TURN)
      }).pipe(Effect.provide(counting())),
    )
  })

  it("ends the same, with the same log, over no service and over a reader that fails", async () => {
    const without = await ended(undefined)
    expect(without).toMatchObject({ state: { _tag: "AwaitingHuman" } })
    expect(await ended(counting())).toEqual(without)
    expect(await ended(throwing())).toEqual(without)
  })

  it("lists its stages with every figure absent where the reader fails", async () => {
    await runFlow([composer("work")], (id) =>
      Effect.gen(function* () {
        yield* create(id, "Add a --json flag")
        expect((yield* named).slice(-3)).toEqual(TURN)
        expect((yield* recent).at(-1)).toMatchObject({ before: {}, after: {} })
        expect(yield* (yield* StageMemory).now).toEqual({})
      }).pipe(Effect.provide(throwing())),
    )
  })
})

/** What a host adds through `EngineEntry.routes`: one route over the services the engine offers. */
const hostRoute: NonNullable<EngineEntry["routes"]> = HttpRouter.empty.pipe(
  HttpRouter.get(
    "/api/traks/memory",
    Effect.gen(function* () {
      const memory = yield* StageMemory
      return yield* ServerResponse.json({
        traks: yield* (yield* Details).held,
        changes: yield* (yield* ChangesMemory).held,
        now: yield* memory.now,
        stages: yield* memory.recent,
      })
    }),
  ),
)

/** What the host's route answers over the engine's own layers, one stage having ended. */
const hostRead = Effect.gen(function* () {
  // Through the preparations the engine built, so the two share one list.
  const preparation = yield* Preparation
  yield* Effect.scoped(preparation.enter("t1", PreparingPhase.SettingUp()))
  const response = yield* serving(hostRoute).get("/memory")
  return yield* Effect.promise((): Promise<unknown> => ServerResponse.toWeb(response).json())
})

describe("a host's own route", () => {
  it("reads both memories, the recent stages and one reading from the engine's layers", async () => {
    const body = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const repo = yield* testRepo
          const { layer } = yield* scriptedAgent([])
          return yield* Effect.provide(hostRead, engineLayers(repo, { scripted: layer }))
        }),
      ),
    )
    expect(body).toMatchObject({
      traks: [],
      changes: { slices: 0, bytes: 0 },
      now: { rss: aNumber, heapUsed: aNumber },
      stages: [{ seq: 1, trak: "t1", stage: "SettingUp", outcome: "done" }],
    })
  }, 20_000)
})
