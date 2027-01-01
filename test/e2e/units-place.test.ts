// What a checkout's units are told of where they run, and what becomes of a unit whose
// `place:` names the other place. A job's run, a tool's install and a process's run are each
// handed `ORKESTRA_SANDBOX`: `0` on the engine's machine, `1` in a runner's sandbox. A job or
// tool limited to the other place is not run: its status reads passed, a call of its trigger
// runs the real program at once, a unit that needs it starts, and the log says
// `UnitSkipped`. An explicit start of a process limited to the other place runs it.
//
// The jobs and tools run on the real adapter over real shells, and each script writes what it
// was told to a file. The runner is scripted: its `placeOf` says its sandbox holds every
// checkout, while every spawn stays on this machine, so the value comes from what the engine
// knows of the checkout's place. A process runs over a Process fake that records the
// environment each run is handed, as `process-addresses.test.ts` does.

import { createServer } from "node:net"
import { readFileSync } from "node:fs"
import { basename, join } from "node:path"
import { Effect, Layer, Ref, Schedule, Stream } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Process } from "../../src/agent/ports/process.js"
import { Lib } from "../../src/library/ports/library.js"
import type { UnitSources } from "../../src/library/logic/units.js"
import type { HostedProcess } from "../../src/library/types/process.js"
import type { SandboxTool } from "../../src/library/types/tool.js"
import type { UnitPlace } from "../../src/library/types/unit.js"
import { Sandboxes } from "../../src/vcs/ports/sandboxes.js"
import { ShellHostedProcessesLayer } from "../../src/workflow/adapters/processes-shell.js"
import { NoSandboxesLayer } from "../../src/workflow/adapters/sandboxes-none.js"
import type { Event } from "../../src/workflow/domain/event.js"
import { HostedProcesses } from "../../src/workflow/ports/hosted-processes.js"
import type { Units } from "../../src/workflow/ports/units.js"
import { processFrames } from "../support/fake-servers.js"
import { library } from "../support/library.js"
import { inheritedEnvironment } from "../support/scripted-environment.js"
import {
  bash,
  executable,
  job,
  order,
  prepared,
  scratch,
  shimmed,
  sources,
  statusOf,
  TRAK,
  unitsOverShells,
  until,
} from "../support/units.js"

const PLACES = [
  { where: "on the engine's machine", here: "host", flag: "0" },
  { where: "in a runner's sandbox", here: "sandbox", flag: "1" },
] satisfies readonly { where: string; here: UnitPlace; flag: string }[]

const other = (place: UnitPlace): UnitPlace => (place === "host" ? "sandbox" : "host")

/** A runner whose sandbox holds every trak and every checkout, on this machine's disk. */
const holdingEvery = Layer.effect(
  Sandboxes,
  Effect.map(Sandboxes, (none) => ({
    ...none,
    holds: () => Effect.succeed(true),
    placeOf: (path: string) => Effect.succeed({ trak: TRAK, path }),
  })),
).pipe(Layer.provide(NoSandboxesLayer))

afterEach(() => {
  vi.unstubAllEnvs()
})

/**
 * Run `body` over the units adapter with nobody listening for a shim, so every unit is
 * queued at once, in `here`. In a sandbox a tool installs under `$HOME`, which is the
 * test's own.
 */
const unitsIn = <A, E>(here: UnitPlace, body: Effect.Effect<A, E, Units>) => {
  if (here === "sandbox") vi.stubEnv("HOME", scratch("home-"))
  const layer = unitsOverShells(
    { toolsRoot: join(scratch("tools-"), "tools") },
    here === "sandbox" ? holdingEvery : Layer.empty,
  )
  return Effect.runPromise(Effect.scoped(body).pipe(Effect.provide(layer)))
}

/** A tool whose install writes what it was told to `<dir>/told-<name>`, and installs `name`. */
const tellingTool = (dir: string, name: string, place?: UnitPlace): [string, SandboxTool] => {
  const path = executable(
    join(dir, "tools", `${name}.sh`),
    [
      "#!/bin/bash",
      `echo "\${ORKESTRA_SANDBOX-unset}" > ${dir}/told-${name}`,
      `printf '#!/bin/sh\\necho installed ${name}\\n' > "$1/${name}"`,
      `chmod 755 "$1/${name}"`,
      "",
    ].join("\n"),
  )
  return [
    name,
    {
      name,
      description: "d",
      version: "1.0",
      triggers: [name],
      warm: false,
      priority: false,
      needs: [],
      ...(place === undefined ? {} : { place }),
      path,
    },
  ]
}

/** What a script wrote it was told, or `absent` where it never ran. */
const toldIn = (dir: string, name: string): string => {
  try {
    return readFileSync(join(dir, `told-${name}`), "utf8").trim()
  } catch {
    return "absent"
  }
}

/** Wait until each of `names` reads passed in `checkout`. */
const allPassed = (checkout: string, names: readonly string[]) =>
  until(() => names.every((n) => statusOf(checkout, n) === "passed"))

/** The tags and units of what the adapter reported. */
const tags = (events: Ref.Ref<readonly Event[]>) =>
  Effect.map(Ref.get(events), (all) => all.map((e) => `${e._tag} ${"unit" in e ? e.unit : ""}`))

/** Wait until each of `names` is reported passed, which follows its status file reading so. */
const passesReported = (events: Ref.Ref<readonly Event[]>, names: readonly string[]) =>
  Effect.repeat(tags(events), {
    until: (now) => names.every((n) => now.includes(`UnitPassed ${n}`)),
    schedule: Schedule.spaced("50 millis"),
  })

describe.each(PLACES)("a checkout's units $where", ({ here, flag }) => {
  it(`tell a job's run and a tool's install ${flag}`, async () => {
    const dir = scratch("told-")
    const checkout = scratch("checkout-")
    const src: UnitSources = sources({
      jobs: new Map([
        job(dir, "probe", { body: `echo "\${ORKESTRA_SANDBOX-unset}" > ${dir}/told-probe` }),
      ]),
      tools: new Map([tellingTool(dir, "probe-tool")]),
    })
    await unitsIn(
      here,
      Effect.gen(function* () {
        yield* prepared(checkout, src)
        yield* allPassed(checkout, ["probe", "probe-tool"])
      }),
    )
    expect({ job: toldIn(dir, "probe"), tool: toldIn(dir, "probe-tool") }).toEqual({
      job: flag,
      tool: flag,
    })
  })

  it(`skip a job and a tool limited to the ${other(here)}, and run those limited to the ${here}`, async () => {
    const dir = scratch("limited-")
    const checkout = scratch("checkout-")
    const real = scratch("real-")
    executable(join(real, "theirs-cmd"), "#!/bin/sh\necho real theirs-cmd\n")
    executable(join(real, "theirs-tool"), "#!/bin/sh\necho real theirs-tool\n")
    const src = sources({
      jobs: new Map([
        job(dir, "theirs", { place: other(here), triggers: ["theirs-cmd"] }),
        job(dir, "mine", { place: here }),
        job(dir, "after", { needs: ["theirs", "theirs-tool"] }),
      ]),
      tools: new Map([
        tellingTool(dir, "theirs-tool", other(here)),
        tellingTool(dir, "mine-tool", here),
      ]),
    })
    const { told, calls } = await unitsIn(
      here,
      Effect.gen(function* () {
        const events = yield* prepared(checkout, src)
        yield* allPassed(checkout, ["mine", "after", "mine-tool"])
        yield* passesReported(events, ["mine", "after", "mine-tool"])
        // The shims first, then the real programs, as a turn on this machine finds them.
        const shimsFirst = { PATH: `${shimmed(checkout)["PATH"] ?? ""}:${real}` }
        const ran = [
          yield* bash(checkout, "theirs-cmd", shimsFirst),
          yield* bash(checkout, "theirs-tool", shimsFirst),
        ]
        return { told: yield* tags(events), calls: ran }
      }),
    )
    expect(statusOf(checkout, "theirs")).toBe("passed")
    expect(statusOf(checkout, "theirs-tool")).toBe("passed")
    expect([...order(dir)].sort()).toEqual(["after", "mine"])
    expect({ theirs: toldIn(dir, "theirs-tool"), mine: toldIn(dir, "mine-tool") }).toEqual({
      theirs: "absent",
      mine: flag,
    })
    expect(told).toEqual(
      expect.arrayContaining([
        "UnitSkipped theirs",
        "UnitSkipped theirs-tool",
        "UnitPassed mine",
        "UnitPassed mine-tool",
        "UnitPassed after",
      ]),
    )
    expect(told).not.toContain("UnitStarted theirs")
    expect(told).not.toContain("UnitStarted theirs-tool")
    expect(calls.map((c) => [c.code, c.stdout.trim(), c.stderr.includes("waiting for")])).toEqual([
      [0, "real theirs-cmd", false],
      [0, "real theirs-tool", false],
    ])
  })
})

describe.each(PLACES)("a trigger two units list $where", ({ here }) => {
  it(`waits for the unit that runs, not the one limited to the ${other(here)}, on a shared trigger`, async () => {
    const dir = scratch("shared-")
    const checkout = scratch("checkout-")
    const real = scratch("real-")
    executable(join(real, "fakerake"), '#!/bin/sh\necho "rake ran $1"\n')
    const src = sources({
      jobs: new Map([
        job(dir, "theirs", { place: other(here), triggers: ["fakerake"] }),
        job(dir, "mine", { place: here, triggers: ["fakerake"] }),
      ]),
    })
    const ran = await unitsIn(
      here,
      Effect.gen(function* () {
        yield* prepared(checkout, src)
        yield* allPassed(checkout, ["theirs", "mine"])
        return yield* bash(checkout, "fakerake db:migrate", {
          PATH: `${shimmed(checkout)["PATH"] ?? ""}:${real}`,
        })
      }),
    )
    expect(statusOf(checkout, "theirs")).toBe("passed")
    expect(order(dir)).toEqual(["mine"])
    expect([ran.code, ran.stdout.trim()]).toEqual([0, "rake ran db:migrate"])
  })
})

const CWD = "/checkout"

const declare = (name: string, place: UnitPlace): HostedProcess => ({
  name,
  description: `the ${name} process`,
  page: false,
  readySeconds: 5,
  needs: [],
  triggers: [],
  warm: false,
  priority: false,
  place,
  path: `/scripts/${name}.sh`,
})

const listening = (port: number) =>
  Effect.gen(function* () {
    const server = createServer((socket) => socket.end())
    yield* Effect.addFinalizer(() => Effect.sync(() => server.close()))
    yield* Effect.async<void>((resume) => {
      server.listen({ port, host: "127.0.0.1" }, () => {
        resume(Effect.void)
      })
    })
  })

/**
 * Each run's environment, by script name. A run listens on its `$PORT` here at once where
 * `listens`; in a sandbox the probe — the spawn without `$PORT` — answers from `::1`, and the
 * tunnel listens here instead.
 */
const recordingProcess = (envs: Map<string, Readonly<Record<string, string>>>, listens: boolean) =>
  Layer.succeed(Process, {
    spawn: (spec) =>
      Effect.gen(function* () {
        const port = spec.env["PORT"]
        if (port === undefined) {
          return {
            pid: 1,
            lines: Stream.make("::1"),
            exited: Effect.succeed({ code: 0, signal: undefined, stderr: "" }),
            send: () => Effect.void,
            endInput: Effect.void,
          }
        }
        envs.set(basename(spec.args[2] ?? "", ".sh"), spec.env)
        if (listens) yield* listening(Number(port))
        return {
          pid: envs.size + 1000,
          lines: Stream.empty,
          exited: Effect.never,
          send: () => Effect.void,
          endInput: Effect.void,
        }
      }),
    isAlive: () => Effect.succeed(false),
    kill: () => Effect.void,
    startTime: (pid) => Effect.succeed(`started ${String(pid)}`),
    killExec: () => Effect.void,
  })

/** A runner holding the trak, whose tunnel for a port listens here. */
const tunneling = Layer.effect(
  Sandboxes,
  Effect.map(Sandboxes, (none) => ({
    ...none,
    holds: () => Effect.succeed(true),
    expose: (_id: string, port: number) =>
      Effect.as(listening(port), { pid: 2, ended: Effect.never }),
  })),
).pipe(Layer.provide(NoSandboxesLayer))

/**
 * The real hosted-process supervisor over `declared`, in `here`, every run's environment
 * kept in `envs` by script name.
 */
const hostedIn = (
  here: UnitPlace,
  declared: readonly HostedProcess[],
  envs: Map<string, Readonly<Record<string, string>>>,
) =>
  ShellHostedProcessesLayer({ record: undefined, pages: undefined }).pipe(
    Layer.provide(
      Layer.mergeAll(
        recordingProcess(envs, here === "host"),
        inheritedEnvironment,
        processFrames().layer,
        Layer.succeed(Lib, library({ processes: new Map(declared.map((p) => [p.name, p])) })),
        here === "sandbox" ? tunneling : Layer.empty,
      ),
    ),
  )

describe.each(PLACES)("a process limited to the other place, started $where", ({ here, flag }) => {
  it(`runs, told ${flag}`, async () => {
    const envs = new Map<string, Readonly<Record<string, string>>>()
    const layer = hostedIn(here, [declare("web", other(here))], envs)
    const run = await Effect.runPromise(
      Effect.gen(function* () {
        return yield* (yield* HostedProcesses).start(TRAK, CWD, "web")
      }).pipe(Effect.provide(layer), Effect.orDie),
    )
    expect({ state: run.state._tag, told: envs.get("web")?.["ORKESTRA_SANDBOX"] }).toEqual({
      state: "Running",
      told: flag,
    })
  })
})

/**
 * Prepare `declared` as a checkout's units in `here`, the process units run by the real
 * supervisor, and wait until every name in `ready` reads passed. Answers the tags the
 * adapter reported, the checkout, and the environment each process run was handed.
 */
const processUnitsIn = async (
  here: UnitPlace,
  declared: readonly HostedProcess[],
  ready: readonly string[],
) => {
  const envs = new Map<string, Readonly<Record<string, string>>>()
  const checkout = scratch("checkout-")
  const layer = unitsOverShells(
    { toolsRoot: join(scratch("tools-"), "tools") },
    here === "sandbox" ? holdingEvery : Layer.empty,
    hostedIn(here, declared, envs),
  )
  const told = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const events = yield* prepared(
          checkout,
          sources({ processes: new Map(declared.map((p) => [p.name, p])) }),
        )
        yield* allPassed(checkout, ready)
        return yield* tags(events)
      }),
    ).pipe(Effect.provide(layer)),
  )
  return { told, checkout, envs }
}

describe.each(PLACES)("a process unit $where", ({ here, flag }) => {
  it(`limited to the ${other(here)} and warm, reads passed and never runs`, async () => {
    const db = { ...declare("db", other(here)), warm: true }
    const { told, checkout, envs } = await processUnitsIn(here, [db], [])
    expect({ status: statusOf(checkout, "db"), ran: envs.has("db"), told }).toEqual({
      status: "passed",
      ran: false,
      told: ["UnitSkipped db"],
    })
  })

  it(`limited to the ${other(here)}, starts when a warm process needs it, told ${flag}`, async () => {
    const db = declare("db", other(here))
    const web = { ...declare("web", here), warm: true, needs: ["db"] }
    const { told, checkout, envs } = await processUnitsIn(here, [db, web], ["web"])
    expect({
      status: statusOf(checkout, "db"),
      told,
      ran: ["db", "web"].map((n) => envs.get(n)?.["ORKESTRA_SANDBOX"]),
    }).toEqual({ status: "passed", told: ["UnitSkipped db"], ran: [flag, flag] })
  })
})
