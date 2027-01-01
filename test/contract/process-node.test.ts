// The Node adapter against real processes. Slower than the rest of the suite
// and worth it: signals are the one thing a fake cannot be honest about.

import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Chunk, Effect, Either, Layer, Stream } from "effect"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  NodeProcessLayer,
  nodeProcessLayerOf,
  nodeProcessLayerWithGrace,
} from "../../src/agent/adapters/process-node.js"
import { EngineEnv } from "../../src/agent/ports/engine-env.js"
import { Process } from "../../src/agent/ports/process.js"
import { processContract } from "./process.js"

processContract({
  label: "node",
  layer: NodeProcessLayer,
  // The holder ignores SIGTERM, so its case waits the whole grace before the SIGKILL.
  shortGrace: nodeProcessLayerWithGrace(200),
})

/**
 * A process that prints and exits before anything pulls its output — an agent CLI faster
 * than the consumer, which handles `Spawned` (transcript, `run.json`, the event log)
 * before it asks for the first line. The exit is awaited first, so the pull starts once
 * stdout has ended rather than after a sleep that might not be long enough. A hang is
 * reported as `"hung"` rather than left to the test's timeout.
 */
const readAfterExit = Effect.scoped(
  Effect.gen(function* () {
    const p = yield* Process
    const spawned = yield* p.spawn({
      command: "sh",
      args: ["-c", "printf 'one\\ntwo\\nthree\\n'"],
      cwd: mkdtempSync(join(tmpdir(), "process-node-")),
      env: {},
      stdin: undefined,
      holdStdin: false,
    })
    yield* spawned.exited.pipe(Effect.timeout("5 seconds"))
    return yield* Stream.runCollect(spawned.lines).pipe(
      Effect.timeoutTo({
        duration: "2 seconds",
        onSuccess: (chunk): readonly string[] | "hung" => [...chunk],
        onTimeout: () => "hung" as const,
      }),
    )
  }),
)

/** Spawn `command` in `cwd`, and whatever came of it. */
const spawnIn = (command: string, cwd: string) =>
  Effect.flatMap(Process, (p) =>
    Effect.scoped(
      Effect.either(
        p.spawn({ command, args: [], cwd, env: {}, stdin: undefined, holdStdin: false }),
      ),
    ),
  ).pipe(Effect.provide(NodeProcessLayer))

describe("Process: node", () => {
  it("delivers every line of a process that exited before its output was read", async () => {
    // A turn whose agent printed its whole reply and exited before the provider pulled
    // the first line sat in AgentWorking with nothing after `Spawned` in its transcript.
    const lines = await Effect.runPromise(
      readAfterExit.pipe(Effect.provide(NodeProcessLayer), Effect.orDie),
    )
    expect(lines).toEqual(["one", "two", "three"])
  }, 20_000)

  it("hands a reader that fell behind every line, in order, as chunks of what was waiting", async () => {
    // More than the unread limit, so stdout is paused and resumed on the way through.
    const script = "for (let i = 0; i < 20000; i++) console.log(i)"
    const chunks = await Effect.runPromise(
      Effect.flatMap(Process, (p) =>
        Effect.scoped(
          Effect.gen(function* () {
            const spawned = yield* p.spawn({
              command: process.execPath,
              args: ["-e", script],
              cwd: mkdtempSync(join(tmpdir(), "process-node-")),
              env: {},
              stdin: undefined,
              holdStdin: false,
            })
            return [...(yield* Stream.runCollect(Stream.chunks(spawned.lines)))]
          }),
        ),
      ).pipe(Effect.provide(NodeProcessLayer)),
    )
    const lines = chunks.flatMap(Chunk.toReadonlyArray)
    expect(lines).toEqual(Array.from({ length: 20000 }, (_, i) => String(i)))
    // A step per line is what made reading a long patch cost megabytes of garbage.
    expect(chunks.length).toBeLessThan(lines.length / 10)
  }, 20_000)

  it("says a command that is not installed is missing, and a checkout that went is not", async () => {
    // Node answers both with `spawn … ENOENT`. Only the first is a CLI another model fixes.
    const here = mkdtempSync(join(tmpdir(), "process-node-"))
    const missing = await Effect.runPromise(spawnIn("orkestra-no-such-cli", here))
    expect(Either.isLeft(missing) ? missing.left.missing : "spawned").toBe(true)
    const gone = await Effect.runPromise(spawnIn("sh", join(here, "gone")))
    expect(Either.isLeft(gone) ? gone.left.missing : "spawned").toBeUndefined()
  }, 20_000)
})

/** The variables of these tests that a child of `layer` is given, sorted. */
const givenBy = (layer: Layer.Layer<Process>) =>
  Effect.gen(function* () {
    const spawned = yield* (yield* Process).spawn({
      command: "env",
      args: [],
      cwd: mkdtempSync(join(tmpdir(), "process-env-")),
      env: { FROM_SPEC: "spec" },
      stdin: undefined,
      holdStdin: false,
      inherits: { INHERITED: "fetched" },
    })
    const lines = [...(yield* Stream.runCollect(spawned.lines))]
    return lines
      .filter((l) =>
        /^(?:SHARED|ONLY_PROCESS|FROM_SPEC|INHERITED|ORKESTRA_X|OPENAI_API_KEY)=/u.test(l),
      )
      .toSorted()
  }).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise)

describe("the environment a child is given", () => {
  const handed = {
    PATH: process.env["PATH"],
    NODE_OPTIONS: process.env["NODE_OPTIONS"],
    SHARED: "handed",
    ORKESTRA_X: "stripped",
    OPENAI_API_KEY: "stripped",
  }
  const HANDED = ["FROM_SPEC=spec", "INHERITED=fetched", "SHARED=handed"]

  beforeEach(() => {
    vi.stubEnv("SHARED", "process")
    vi.stubEnv("ONLY_PROCESS", "process")
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("is the one handed as a value, stripped as the process's is, with nothing from the process", async () => {
    expect(await givenBy(nodeProcessLayerOf(handed))).toEqual(HANDED)
  })

  it("is the engine's own where the layer is built under one, and the process's elsewhere", async () => {
    const under = NodeProcessLayer.pipe(Layer.provide(Layer.succeed(EngineEnv, handed)))
    expect(await givenBy(under)).toEqual(HANDED)
    expect(await givenBy(NodeProcessLayer)).toEqual([
      "FROM_SPEC=spec",
      "INHERITED=fetched",
      "ONLY_PROCESS=process",
      "SHARED=process",
    ])
  })
})
