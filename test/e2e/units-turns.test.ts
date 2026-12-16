// A command a turn runs that calls a trigger, under each CLI: the real provider adapter
// builds the turn's spawn, a stand-in for the CLI keeps what it was handed, and its shell is
// stood in for by `bash -c` in that environment — as Claude's keeps the spawn's PATH, and
// as Codex's rebuilds it, with a bundled directory of its own first and the spawn's own
// directories after (`6-experiment` on codex-cli 0.177.1). Only `BASH_ENV` gets a shim first
// there, and every turn is handed it.
//
// Then a turn that starts after a job named the directory it installed a program into,
// here and under a runner, where the spawn's PATH is the sandbox's own and Claude's shell
// sources a snapshot of PATH taken by a shell that sourced `BASH_ENV`.

import { writeFileSync } from "node:fs"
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
import { Units } from "../../src/workflow/ports/units.js"
import {
  bash,
  executable,
  installing,
  job,
  order,
  prepared,
  scratch,
  sources,
  statusOf,
  until,
  withUnits,
} from "../support/units.js"

const STAND_IN = "stand-in-cli"

/** What the provider adapter hands the CLI's spawn for a turn in `checkout`. */
const spawnedFor = (
  spec: CliProviderSpec,
  checkout: string,
  first: readonly string[] = [join(checkout, ".orkestra", ".shims")],
) =>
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
        first,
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

const calledThroughShebang = (spec: CliProviderSpec) =>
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
      sources({ jobs: new Map([job(dir, "ruby-ready", { triggers: ["fakeruby"] })]) }),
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
    expect(turn.bashEnv).toMatch(/\.orkestra\/\.units\/path\.sh$/)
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
})

/** The first two directories of a PATH a command printed, and what else it printed. */
const printed = (stdout: string) => {
  const [line = "", ...rest] = stdout.split("\n")
  return { first: line.split(":").slice(0, 2), rest: rest.join("\n") }
}

const COMMAND = 'echo "$PATH"; fakeruby turn'

/**
 * A turn under `spec` once `ruby` passed, having installed `fakeruby` where the image has
 * one: here, with the spawn's PATH as the node `Process` builds it, and in a sandbox, with
 * the sandbox's own PATH — the shim directory last — and only `BASH_ENV` handed.
 */
const afterInstall = (spec: CliProviderSpec) =>
  Effect.gen(function* () {
    const dir = scratch("units-")
    const checkout = scratch("checkout-")
    const image = scratch("image-")
    const bundled = scratch("bundled-")
    executable(join(image, "fakeruby"), '#!/bin/sh\necho "the image\'s fakeruby ran $1"\n')
    yield* prepared(
      checkout,
      sources({
        jobs: new Map([
          job(dir, "ruby", { triggers: ["fakeruby"], body: installing(dir, "ruby", "fakeruby") }),
        ]),
      }),
    )
    yield* until(() => statusOf(checkout, "ruby") === "passed")
    const handed = yield* spawnedFor(spec, checkout, yield* (yield* Units).firstOnPath(checkout))
    const imagePath = `${image}:${process.env["PATH"] ?? ""}`
    const here = shellOf(
      spec,
      childEnv({ ...handed, env: { ...handed.env, PATH: imagePath } }),
      bundled,
    )
    const sandboxEnv = {
      ...spawnEnv(process.env, handed.env, handed.withhold),
      PATH: `${imagePath}:${join(checkout, ".orkestra", ".shims")}`,
    }
    // Claude's shell: a snapshot of PATH taken once by a non-interactive bash, which sources
    // `BASH_ENV`, and sourced by every command after `BASH_ENV`.
    const snapshot = join(scratch("snapshot-"), "snapshot.sh")
    const taken = yield* bash(checkout, `printf 'export PATH=%q\\n' "$PATH"`, sandboxEnv)
    writeFileSync(snapshot, taken.stdout)
    const inSandbox = yield* bash(checkout, `. ${snapshot}; ${COMMAND}`, sandboxEnv)
    return {
      here: printed((yield* bash(checkout, COMMAND, here)).stdout),
      inSandbox: printed(inSandbox.stdout),
      dirs: [join(checkout, ".orkestra", ".shims"), join(checkout, "opt", "ruby", "bin")],
    }
  })

describe("a turn that starts after a job named what it installed", () => {
  it("under Claude, finds the installed program first behind the shims, here and in a sandbox", async () => {
    const turn = await withUnits(false, () => afterInstall(claudeSpec))
    expect(turn.here).toEqual({ first: turn.dirs, rest: "pinned fakeruby ran turn\n" })
    expect(turn.inSandbox).toEqual({ first: turn.dirs, rest: "pinned fakeruby ran turn\n" })
  })

  it("under Codex, finds the installed program first behind the shims through `BASH_ENV`", async () => {
    const turn = await withUnits(false, () => afterInstall(codexSpec))
    expect(turn.here).toEqual({ first: turn.dirs, rest: "pinned fakeruby ran turn\n" })
    expect(turn.inSandbox).toEqual({ first: turn.dirs, rest: "pinned fakeruby ran turn\n" })
  })
})
