// A spawn that calls back into `Units` while a call of it is under way — as a host that
// remakes a stale sandbox does, inside the spawn that found it stale, by stopping the trak
// and moving its setup. The adapter is the real one over real shells; its `Process` is the
// node one, but its first spawn stops the trak and moves its setup before it runs.

import { join } from "node:path"
import { Duration, Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Process } from "../../src/agent/ports/process.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { Units, type UnitsShape } from "../../src/workflow/ports/units.js"
import {
  job,
  prepared,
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
    duration: Duration.seconds(5),
    onTimeout: () => new Error(`${what} never ended`),
  })

/** The node `Process`, whose first spawn calls `Units` as a sandbox remake does. */
const remaking = (into: { units?: UnitsShape }) => {
  const seen = { spawns: 0 }
  return Layer.effect(
    Process,
    Effect.map(Process, (real) => ({
      ...real,
      spawn: (spec: Parameters<typeof real.spawn>[0]) =>
        Effect.suspend(() => {
          seen.spawns += 1
          const units = into.units
          if (seen.spawns > 1 || units === undefined) return real.spawn(spec)
          return units
            .stop(TRAK)
            .pipe(
              Effect.zipRight(units.setupMoved(TRAK, { at: "passed" })),
              Effect.zipRight(real.spawn(spec)),
            )
        }),
    })),
  ).pipe(Layer.provide(NodeProcessLayer))
}

describe("a spawn that calls back into the units", () => {
  it("lets a prepare whose spawn stops the trak end, and every trak prepare after it", async () => {
    const dir = scratch("units-reentry-")
    const into: { units?: UnitsShape } = {}
    const layer = unitsOverShells(
      { engine: undefined, toolsRoot: join(scratch("tools-"), "tools") },
      Layer.empty,
      undefined,
      remaking(into),
    )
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
      }).pipe(Effect.provide(layer)),
    )
    expect(standings).toEqual(["passed", "passed"])
  })
})
