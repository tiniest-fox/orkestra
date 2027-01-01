// The shell adapter against the real `bash`, with the library reduced to the one
// field it reads: which script, if any, is the project's. What a hosted engine asks its host
// is `environment-host.test.ts`.

import { tmpdir } from "node:os"
import { Deferred, Effect, Fiber, Layer, Schedule } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Process, type ProcessShape } from "../../src/agent/ports/process.js"
import type { SpawnStage } from "../../src/agent/types/spawn-stage.js"
import { Lib } from "../../src/library/ports/library.js"
import { ShellEnvironmentLayer } from "../../src/workflow/adapters/environment-shell.js"
import { Environment, EnvironmentFailed } from "../../src/workflow/ports/environment.js"
import { gatedClock } from "../support/clock.js"
import { library } from "../support/library.js"
import { environmentContract, script } from "./environment.js"

environmentContract({
  label: "shell",
  layer: (env) =>
    ShellEnvironmentLayer().pipe(
      Layer.provide(Layer.merge(NodeProcessLayer, Layer.succeed(Lib, library({ env })))),
    ),
  timeoutMs: 15_000,
})

/** The script's own timeout, and the limit on its start, each a sleep only the test ends. */
const TIMEOUT_MS = 3_000
const START_LIMIT_MS = 600_000

/** Where a spawn waits: `spawning` holds `proc.spawn` itself, `launched` the command inside it. */
type Hold = "spawning" | "launched"

/**
 * The real `bash`, held before it reaches the script until `release`, as a runner waking
 * its sandbox holds it. `reached` answers the held command's pid, or 0 where there is none yet.
 */
const heldProcess = (hold: Hold) =>
  Effect.gen(function* () {
    const real = yield* Process
    const reached = yield* Deferred.make<number>()
    const release = yield* Deferred.make<void>()
    const shape: ProcessShape = {
      ...real,
      spawn: (spec) =>
        hold === "spawning"
          ? Deferred.succeed(reached, 0).pipe(
              Effect.zipRight(Deferred.await(release)),
              Effect.zipRight(real.spawn(spec)),
            )
          : Effect.gen(function* () {
              const spawned = yield* real.spawn({
                ...spec,
                args: ["-c", 'read -r _; exec "$@" </dev/null', "held", spec.command, ...spec.args],
                holdStdin: true,
              })
              yield* Effect.forkScoped(
                Effect.zipRight(Deferred.await(release), Effect.ignore(spawned.send("go"))),
              )
              yield* Deferred.succeed(reached, spawned.pid)
              return spawned
            }),
    }
    return { shape, reached, release }
  }).pipe(Effect.provide(NodeProcessLayer))

/** A capture over a held spawn, with every sleep of `ms` the test's to end. */
const heldCapture = (
  hold: Hold,
  ms: number,
  onStage?: (stage: SpawnStage) => Effect.Effect<void>,
) =>
  Effect.gen(function* () {
    const clock = gatedClock(ms)
    const { shape, reached, release } = yield* heldProcess(hold)
    const env = script("held", "export ORK_TEST_HELD=1", TIMEOUT_MS / 1000)
    const layer = ShellEnvironmentLayer().pipe(
      Layer.provide(
        Layer.merge(Layer.succeed(Process, shape), Layer.succeed(Lib, library({ env }))),
      ),
    )
    const fiber = yield* Effect.flatMap(Environment, (e) => e.capture(tmpdir(), onStage)).pipe(
      Effect.merge,
      Effect.provide(layer),
      Effect.withClock(clock.clock),
      Effect.fork,
    )
    return { fiber, pid: yield* Deferred.await(reached), release, elapse: clock.elapse }
  })

/** Ends the gated sleeps over and over, so one begun a moment late is ended too. */
const elapsing = (elapse: () => void, times: number) =>
  Effect.repeat(Effect.sync(elapse), {
    times,
    schedule: Schedule.spaced("2 millis"),
  })

describe("the env script's clock, where its spawn waits before the script starts", () => {
  it.each(["spawning", "launched"] as const)(
    "does not run while the spawn is held %s",
    async (hold) => {
      const captured = await Effect.runPromise(
        Effect.gen(function* () {
          const { fiber, release, elapse } = yield* heldCapture(hold, TIMEOUT_MS)
          yield* elapsing(elapse, 20)
          yield* Deferred.succeed(release, undefined)
          return yield* Fiber.join(fiber)
        }),
      )
      expect(captured).toMatchObject({ ORK_TEST_HELD: "1" })
    },
  )

  it("ends a script that never starts, with a reason of its own, and kills the spawn", async () => {
    const ended = await Effect.runPromise(
      Effect.gen(function* () {
        const { fiber, pid, elapse } = yield* heldCapture("launched", START_LIMIT_MS)
        const ticking = yield* Effect.fork(Effect.forever(elapsing(elapse, 20)))
        const answer = yield* Fiber.join(fiber)
        yield* Fiber.interrupt(ticking)
        return { answer, pid }
      }),
    )
    expect(ended.answer).toBeInstanceOf(EnvironmentFailed)
    expect(ended.answer["reason"]).toMatch(/held\.sh` never started: 10m passed/)
    expect(() => process.kill(ended.pid, 0)).toThrow("ESRCH")
  })

  it("leaves the wait to a caller that hears the stages, which limits them itself", async () => {
    const captured = await Effect.runPromise(
      Effect.gen(function* () {
        const { fiber, release, elapse } = yield* heldCapture(
          "launched",
          START_LIMIT_MS,
          () => Effect.void,
        )
        yield* elapsing(elapse, 20)
        yield* Deferred.succeed(release, undefined)
        return yield* Fiber.join(fiber)
      }),
    )
    expect(captured).toMatchObject({ ORK_TEST_HELD: "1" })
  })
})
