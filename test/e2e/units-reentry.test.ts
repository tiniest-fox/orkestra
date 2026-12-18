// What the units do when the calls into them overlap: a spawn that calls back into `Units`
// while a call of it is under way — as a host that remakes a stale sandbox does, inside the
// spawn that found it stale, by stopping the trak and moving its setup — and a unit that
// ends a second time while what its first end started is still being started.
//
// The adapter is the real one over real shells, on the node `Process` wrapped so that a
// chosen spawn does something first: calls `Units`, or waits.

import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { Duration, Effect, Layer, Ref, Schedule } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Process, type ProcessSpec } from "../../src/agent/ports/process.js"
import type { Event } from "../../src/workflow/domain/event.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { Units, type UnitsShape } from "../../src/workflow/ports/units.js"
import {
  job,
  order,
  prepared,
  release,
  scratch,
  sources,
  statusOf,
  TRAK,
  unitsOverShells,
  until,
} from "../support/units.js"

const OTHER = TrakId.make("t2")

/** `effect`, failed rather than left waiting when it has not ended in a few seconds. */
const ended = <A, E, R>(effect: Effect.Effect<A, E, R>, what: string) =>
  Effect.timeoutFail(effect, {
    duration: Duration.seconds(10),
    onTimeout: () => new Error(`${what} never ended`),
  })

/** The node `Process`, running what `before` gives for a spawn ahead of the spawn itself. */
const spawnsAfter = (before: (spec: ProcessSpec, count: number) => Effect.Effect<void>) => {
  const seen = { spawns: 0 }
  return Layer.effect(
    Process,
    Effect.map(Process, (real) => ({
      ...real,
      spawn: (spec: ProcessSpec) =>
        Effect.suspend(() => {
          seen.spawns += 1
          return Effect.zipRight(before(spec, seen.spawns), real.spawn(spec))
        }),
    })),
  ).pipe(Layer.provide(NodeProcessLayer))
}

/** The adapter, its `nth` spawn stopping `TRAK` and moving its setup as a sandbox remake does. */
const remakingAt = (nth: number, into: { units?: UnitsShape }) =>
  unitsOverShells(
    { engine: undefined, toolsRoot: join(scratch("tools-"), "tools") },
    Layer.empty,
    undefined,
    spawnsAfter((_, count) => {
      const units = into.units
      if (count !== nth || units === undefined) return Effect.void
      return Effect.zipRight(units.stop(TRAK), units.setupMoved(TRAK, { at: "passed" }))
    }),
  )

const failedTimes = (events: Ref.Ref<readonly Event[]>, unit: string) =>
  Effect.map(
    Ref.get(events),
    (all) => all.filter((e) => e._tag === "UnitFailed" && e.unit === unit).length,
  )

describe("a spawn that calls back into the units", () => {
  it("lets a prepare whose spawn stops the trak end, and every trak prepare after it", async () => {
    const dir = scratch("units-reentry-")
    const into: { units?: UnitsShape } = {}
    const [first, second] = [scratch("checkout-"), scratch("checkout-")]
    const standings = await Effect.runPromise(
      Effect.gen(function* () {
        into.units = yield* Units
        yield* ended(
          prepared(first, sources({ jobs: new Map([job(dir, "warm", { warm: true })]) })),
          "the prepare whose spawn stopped its trak",
        )
        yield* until(() => statusOf(first, "warm") === "passed")
        yield* ended(
          prepared(
            second,
            sources({ jobs: new Map([job(dir, "other", { warm: true })]) }),
            OTHER,
            new Set(),
            { at: "running" },
          ),
          "a later prepare of another trak",
        )
        yield* ended(into.units.setupMoved(OTHER, { at: "passed" }), "its setupMoved")
        yield* until(() => statusOf(second, "other") === "passed")
        return [statusOf(first, "warm"), statusOf(second, "other")]
      }).pipe(Effect.provide(remakingAt(1, into))),
    )
    expect(standings).toEqual(["passed", "passed"])
  })

  it("runs again what passed before a sandbox remade while its shims were written", async () => {
    const dir = scratch("units-reentry-")
    const checkout = scratch("checkout-")
    // The units directory a run before this one left, so the checkout reads as kept.
    mkdirSync(join(checkout, ".orkestra", ".units"), { recursive: true })
    const into: { units?: UnitsShape } = {}
    const told = await Effect.runPromise(
      Effect.gen(function* () {
        into.units = yield* Units
        // The first spawn asks whether the checkout was remade; the second writes its shims.
        const events = yield* ended(
          prepared(
            checkout,
            sources({ jobs: new Map([job(dir, "tools", { warm: true })]) }),
            TRAK,
            new Set(["tools"]),
          ),
          "the prepare whose layout stopped its trak",
        )
        yield* ended(
          Effect.repeat(Ref.get(events), {
            until: (now) => now.some((e) => e._tag === "UnitPassed"),
            schedule: Schedule.spaced("50 millis"),
          }),
          "the run after the remake",
        )
        return (yield* Ref.get(events)).map((e) => e._tag)
      }).pipe(Effect.provide(remakingAt(2, into))),
    )
    expect(order(dir)).toEqual(["tools"])
    expect(told).toEqual(["CheckoutRemade", "UnitStarted", "UnitPassed"])
  })
})

describe("a unit that ends twice", () => {
  it("starts what its first end started, though it ended again meanwhile", async () => {
    const dir = scratch("units-twice-")
    const checkout = scratch("checkout-")
    const into: { events?: Ref.Ref<readonly Event[]> } = {}
    // `c-next`'s running status, written by `a-fails`'s first end, waits for its second.
    const held = spawnsAfter((spec) => {
      const { events } = into
      const ours = spec.args.includes(join(checkout, ".orkestra", ".units", "c-next"))
      if (!ours || !spec.args.includes("running") || events === undefined) return Effect.void
      return Effect.asVoid(
        Effect.repeat(failedTimes(events, "a-fails"), {
          until: (times) => times >= 2,
          schedule: Schedule.spaced("50 millis"),
        }),
      )
    })
    const layer = unitsOverShells(
      { engine: undefined, toolsRoot: join(scratch("tools-"), "tools") },
      Layer.empty,
      undefined,
      held,
    )
    await Effect.runPromise(
      Effect.gen(function* () {
        const units = yield* Units
        const jobs = new Map([
          job(dir, "a-fails", { warm: true, code: 1 }),
          job(dir, "b-gate", { warm: true, gated: true }),
          job(dir, "c-next", { warm: true }),
        ])
        into.events = yield* prepared(checkout, sources({ jobs }))
        yield* until(() => order(dir).length === 2)
        // Failed where the adapter keeps it: its first end has begun starting `c-next`.
        yield* Effect.repeat(units.standings(TRAK), {
          until: (now) => now?.get("a-fails") === "failed",
          schedule: Schedule.spaced("50 millis"),
        })
        expect(yield* units.request(TRAK, "a-fails")).toBe("queued")
        // `b-gate`'s slot runs `a-fails` again, which fails and ends a second time.
        release(dir, "b-gate")
        yield* ended(
          until(() => statusOf(checkout, "c-next") === "passed"),
          "the start the first end began",
        )
      }).pipe(Effect.provide(layer)),
    )
    expect(order(dir)).toEqual(["a-fails", "b-gate", "a-fails", "c-next"])
  })
})
