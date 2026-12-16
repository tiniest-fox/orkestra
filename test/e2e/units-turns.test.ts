// A command a turn runs that calls a trigger, under each CLI: the real provider adapter
// builds the turn's spawn, and the command line it hands is run on a stand-in for the CLI
// that keeps the PATH its own process started with. Its shell is stood in for by `bash -c`:
//
// - Claude's sources `BASH_ENV`, then a snapshot that restores the PATH the `claude`
//   process started with — Claude Code 2.1.348 writes that into the snapshot, and no
//   startup file reaches it.
// - Codex's rebuilds PATH with a bundled directory of its own first and the process's own
//   directories after (`6-experiment` on codex-cli 0.177.1), then sources `BASH_ENV`.
//
// Here the spawn's PATH is what the node `Process` builds; in a sandbox it is the
// sandbox's own, with the shim directory last and no `pathFirst`.

import { execFile } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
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

/** A stand-in for the CLI, which writes the PATH its process started with to `<it>.path`. */
const standIn = (): string => {
  const path = join(scratch("cli-"), "stand-in-cli")
  return executable(path, `#!/bin/sh\nprintf '%s' "$PATH" > ${path}.path\n`)
}

/** What the provider adapter hands the CLI's spawn for a turn in `checkout`. */
const spawnedFor = (
  spec: CliProviderSpec,
  checkout: string,
  cli: string,
  first: readonly string[] = [join(checkout, ".orkestra", ".shims")],
) =>
  Effect.gen(function* () {
    const handed = yield* Deferred.make<ProcessSpec>()
    const proc = {
      ...makeNodeProcess,
      spawn: (p: ProcessSpec) =>
        p.command !== cli && !p.args.includes(cli)
          ? makeNodeProcess.spawn(p)
          : Effect.as(Deferred.succeed(handed, p), {
              pid: 4244,
              lines: Stream.empty,
              exited: Effect.succeed({ code: 1, signal: undefined, stderr: "stand-in" }),
              send: () => Effect.void,
              endInput: Effect.void,
            }),
    }
    const adapter = yield* makeCliProvider({ ...spec, command: cli }).pipe(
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

/**
 * The handed command line run in `env`, the PATH the CLI's process started with, and that
 * environment with it: here, `env` is the node `Process`'s; in a sandbox, the sandbox's.
 */
const started = (handed: ProcessSpec, cli: string, cwd: string, env: Record<string, string>) =>
  Effect.async<Record<string, string>>((resume) => {
    execFile(handed.command, [...handed.args], { cwd, env }, () => {
      resume(Effect.sync(() => ({ ...env, PATH: readFileSync(`${cli}.path`, "utf8") })))
    })
  })

/** The child's environment as the node `Process` would build it on this machine. */
const childEnv = (p: ProcessSpec) =>
  pathFirst(spawnEnv(process.env, p.env, p.withhold), p.pathFirst)

/**
 * The CLI's shell over its process's environment `env`, running `command`: Claude's
 * restores the process PATH after `BASH_ENV`; Codex's puts `bundled` first and the process's
 * own directories after it, the shim directory last, and `BASH_ENV` reorders that.
 */
const inShellOf = (
  spec: CliProviderSpec,
  cwd: string,
  env: Record<string, string>,
  bundled: string,
  command: string,
) => {
  if (spec !== codexSpec) {
    const snapshot = join(scratch("snapshot-"), "snapshot.sh")
    writeFileSync(snapshot, `export PATH='${env["PATH"] ?? ""}'\n`)
    return bash(cwd, `. ${snapshot}; ${command}`, env)
  }
  const dirs = (env["PATH"] ?? "").split(":")
  const shims = dirs.find((d) => d.endsWith("/.orkestra/.shims")) ?? ""
  const rest = dirs.filter((d) => d !== shims)
  return bash(cwd, command, { ...env, PATH: [bundled, ...rest, shims].join(":") })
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
    const cli = standIn()
    const handed = yield* spawnedFor(spec, checkout, cli)
    const env = yield* started(
      handed,
      cli,
      checkout,
      childEnv({ ...handed, env: { ...handed.env, PATH: `${real}:${process.env["PATH"] ?? ""}` } }),
    )
    // Under Codex, first with `BASH_ENV` taken away, which never reaches a shim there.
    const without =
      spec === codexSpec
        ? yield* inShellOf(spec, checkout, { ...env, BASH_ENV: "" }, bundled, "./bin/rspec")
        : undefined
    const startedWithout = order(dir)
    const ran = yield* inShellOf(spec, checkout, env, bundled, "./bin/rspec")
    return { ran, without, startedWithout, bashEnv: handed.env["BASH_ENV"], order: order(dir) }
  })

describe("a turn's command that calls a trigger", () => {
  it("under Claude, finds the shim first on its process's PATH, waits for the unit and runs", async () => {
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

/** The first two directories of a PATH a command printed, and what else it printed. */
const printed = (stdout: string) => {
  const [line = "", ...rest] = stdout.split("\n")
  return { first: line.split(":").slice(0, 2), rest: rest.join("\n") }
}

const COMMAND = 'echo "$PATH"; fakeruby turn'

/**
 * A turn under `spec` once `ruby` passed, having installed `fakeruby` where the image has
 * one: here, and in a sandbox, whose own PATH has the shim directory last. `bare` is the
 * sandbox's turn had its CLI been started on that PATH as it stands, with `BASH_ENV` alone.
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
    const cli = standIn()
    const first = yield* (yield* Units).firstOnPath(checkout)
    const handed = yield* spawnedFor(spec, checkout, cli, first)
    const imagePath = `${image}:${process.env["PATH"] ?? ""}`
    const sandbox = {
      ...spawnEnv(process.env, handed.env, handed.withhold),
      PATH: `${imagePath}:${join(checkout, ".orkestra", ".shims")}`,
    }
    const here = childEnv({ ...handed, env: { ...handed.env, PATH: imagePath } })
    const turn = (env: Record<string, string>) =>
      Effect.map(inShellOf(spec, checkout, env, bundled, COMMAND), (ran) => printed(ran.stdout))
    return {
      here: yield* turn(yield* started(handed, cli, checkout, here)),
      inSandbox: yield* turn(yield* started(handed, cli, checkout, sandbox)),
      bare: yield* turn(sandbox),
      dirs: [join(checkout, ".orkestra", ".shims"), join(checkout, "opt", "ruby", "bin")],
    }
  })

describe("a turn that starts after a job named what it installed", () => {
  it("under Claude, finds the installed program first behind the shims, here and in a sandbox", async () => {
    const turn = await withUnits(false, () => afterInstall(claudeSpec))
    expect(turn.here).toEqual({ first: turn.dirs, rest: "pinned fakeruby ran turn\n" })
    expect(turn.inSandbox).toEqual({ first: turn.dirs, rest: "pinned fakeruby ran turn\n" })
    // The snapshot undoes `BASH_ENV`: only the PATH `claude` started with reorders it.
    expect(turn.bare.rest).toBe("the image's fakeruby ran turn\n")
  })

  it("under Codex, finds the installed program first behind the shims, here and in a sandbox", async () => {
    const turn = await withUnits(false, () => afterInstall(codexSpec))
    expect(turn.here).toEqual({ first: turn.dirs, rest: "pinned fakeruby ran turn\n" })
    expect(turn.inSandbox).toEqual({ first: turn.dirs, rest: "pinned fakeruby ran turn\n" })
    expect(turn.bare).toEqual({ first: turn.dirs, rest: "pinned fakeruby ran turn\n" })
  })
})
