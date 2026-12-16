// A command a turn runs that calls a trigger, under each CLI: the real provider adapter
// builds the turn's spawn, a stand-in for the CLI keeps what it was handed, and its shell is
// stood in for by `bash -c` in that environment — as Claude's keeps the spawn's PATH, and
// as Codex's rebuilds it, with a bundled directory of its own first and the spawn's own
// directories after (`6-experiment` on codex-cli 0.177.1). Only `BASH_ENV` gets a shim first
// there, and the Codex spec asks for it.

import { join } from "node:path"
import { Deferred, Effect, Layer, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { makeCliProvider } from "../../src/agent/adapters/cli-provider.js"
import { makeNodeProcess } from "../../src/agent/adapters/process-node.js"
import { pathFirst, spawnEnv } from "../../src/agent/logic/spawn-env.js"
import { Process, type ProcessSpec } from "../../src/agent/ports/process.js"
import type { CliProviderSpec } from "../../src/agent/ports/provider.js"
import { claudeSpec } from "../../src/agent/providers/claude/index.js"
import { codexSpec } from "../../src/agent/providers/codex/index.js"
import { SessionId, type SessionRequest } from "../../src/agent/types/session.js"
import {
  bash,
  executable,
  job,
  order,
  prepared,
  scratch,
  sources,
  withUnits,
} from "../support/units.js"

const STAND_IN = "stand-in-cli"

/** What the provider adapter hands the CLI's spawn for a turn in `checkout`. */
const spawnedFor = (spec: CliProviderSpec, checkout: string) =>
  Effect.gen(function* () {
    const handed = yield* Deferred.make<ProcessSpec>()
    const proc = {
      ...makeNodeProcess,
      spawn: (p: ProcessSpec) =>
        p.command !== STAND_IN
          ? makeNodeProcess.spawn(p)
          : Effect.as(Deferred.succeed(handed, p), {
              pid: 4244,
              lines: Stream.empty,
              exited: Effect.succeed({ code: 1, signal: undefined, stderr: "stand-in" }),
              send: () => Effect.void,
              endInput: Effect.void,
            }),
    }
    const adapter = yield* makeCliProvider({ ...spec, command: STAND_IN }).pipe(
      Effect.provide(Layer.succeed(Process, proc)),
    )
    const req: SessionRequest = {
      prompt: "run the specs",
      cwd: checkout,
      model: "m",
      effort: undefined,
      sessionId: SessionId.make("s1"),
      toolAccess: "write",
      permission: "full",
      resumeFrom: undefined,
      inherited: false,
      brief: undefined,
      env: {},
      shims: {
        dir: join(checkout, ".orkestra", ".shims"),
        pathFile: join(checkout, ".orkestra", ".units", "path.sh"),
      },
    }
    yield* Effect.either(Stream.runDrain(adapter.run(req)))
    return yield* Deferred.await(handed)
  })

/** The child's environment as the node `Process` would build it on this machine. */
const childEnv = (p: ProcessSpec) =>
  pathFirst(spawnEnv(process.env, p.env, p.withhold), p.pathFirst)

/**
 * The CLI's shell: Claude's keeps the spawn's PATH; Codex's puts its bundled directory
 * first and the spawn's own after it, shim directory included, then sources `BASH_ENV`.
 */
const shellOf = (spec: CliProviderSpec, env: Record<string, string>, bundled: string) => {
  if (spec !== codexSpec) return env
  const shims = (env["PATH"] ?? "").split(":")[0] ?? ""
  const rest = (env["PATH"] ?? "").split(":").filter((d) => d !== shims)
  return { ...env, PATH: [bundled, ...rest, shims].join(":") }
}

/** A turn under `spec` runs `./bin/rspec`, whose shebang calls `fakeruby`, which `units` list. */
const calledThroughShebang = (spec: CliProviderSpec, units: readonly string[] = ["ruby-ready"]) =>
  Effect.gen(function* () {
    const dir = scratch("units-")
    const checkout = scratch("checkout-")
    const real = scratch("real-")
    // What a CLI bundles ahead of everything, holding a program of the trigger's name.
    const bundled = scratch("bundled-")
    executable(join(real, "fakeruby"), '#!/bin/sh\necho "fakeruby ran $1"\n')
    executable(join(bundled, "fakeruby"), '#!/bin/sh\necho "the bundled one ran"\n')
    executable(join(checkout, "bin", "rspec"), "#!/usr/bin/env fakeruby\nputs 'spec'\n")
    yield* prepared(
      checkout,
      sources({ jobs: new Map(units.map((n) => job(dir, n, { triggers: ["fakeruby"] }))) }),
    )
    const handed = yield* spawnedFor(spec, checkout)
    const env = childEnv({
      ...handed,
      env: { ...handed.env, PATH: `${real}:${process.env["PATH"] ?? ""}` },
    })
    const shell = shellOf(spec, env, bundled)
    // Under Codex, first with `BASH_ENV` taken away, which never reaches a shim there.
    const without =
      spec === codexSpec
        ? yield* bash(checkout, "./bin/rspec", { ...shell, BASH_ENV: "" })
        : undefined
    const startedWithout = order(dir)
    const ran = yield* bash(checkout, "./bin/rspec", shell)
    return { ran, without, startedWithout, bashEnv: handed.env["BASH_ENV"], order: order(dir) }
  })

describe("a turn's command that calls a trigger", () => {
  it("under Claude, finds the shim first on the spawn's PATH, waits for the unit and runs", async () => {
    const turn = await withUnits(true, () => calledThroughShebang(claudeSpec))
    expect(turn.bashEnv).toBeUndefined()
    expect(turn.order).toEqual(["ruby-ready"])
    expect(turn.ran).toMatchObject({ code: 0, stdout: "fakeruby ran ./bin/rspec\n" })
    expect(turn.ran.stderr).toContain("waiting for ruby-ready (0 s so far)")
  })

  it("under Codex, finds the shim first through `BASH_ENV`, waits for the unit and runs", async () => {
    const turn = await withUnits(true, () => calledThroughShebang(codexSpec))
    expect(turn.bashEnv).toMatch(/\.orkestra\/\.units\/path\.sh$/)
    expect(turn.startedWithout).toEqual([])
    expect(turn.without?.stderr).not.toContain("waiting for")
    expect(turn.order).toEqual(["ruby-ready"])
    // Past the shim, the next program of the name is the CLI's own bundled one — as
    // Codex's `rg` shim runs Codex's bundled `rg`. Without `BASH_ENV` it would have run
    // with no wait at all.
    expect(turn.ran).toMatchObject({ code: 0, stdout: "the bundled one ran\n" })
    expect(turn.ran.stderr).toContain("waiting for ruby-ready (0 s so far)")
  })

  it.each([
    ["Claude", claudeSpec],
    ["Codex", codexSpec],
  ])("under %s, waits for both units that list the trigger, then runs", async (_, spec) => {
    const turn = await withUnits(true, () =>
      calledThroughShebang(spec, ["databases", "ruby-ready"]),
    )
    expect(turn.order.toSorted()).toEqual(["databases", "ruby-ready"])
    expect(turn.ran.code).toBe(0)
    expect(turn.ran.stderr).toContain("waiting for databases (0 s so far)")
    expect(turn.ran.stderr).toContain("waiting for ruby-ready (0 s so far)")
  })
})
