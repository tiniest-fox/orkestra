// A checkout's units over real shells: the shim adapter on the node `Process` and the real
// check runner, scripts written into a temporary directory, an optional loopback server
// standing in for the engine's unit route, and a way to run a command the way a turn or a
// check runs one in the checkout.

import { execFile } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer, Ref, Runtime, Schedule } from "effect"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import type { UnitSources } from "../../src/library/logic/units.js"
import type { Process } from "../../src/agent/ports/process.js"
import type { Job } from "../../src/library/types/job.js"
import type { SandboxTool } from "../../src/library/types/tool.js"
import type { Sandboxes } from "../../src/vcs/ports/sandboxes.js"
import { ShellChecksLayer } from "../../src/workflow/adapters/checks-shell.js"
import { PubSubFeedLayer } from "../../src/workflow/adapters/feed-pubsub.js"
import { ShellUnitsLayer, type UnitsOptions } from "../../src/workflow/adapters/units-shell.js"
import type { Event } from "../../src/workflow/domain/event.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { HostedProcesses } from "../../src/workflow/ports/hosted-processes.js"
import { type SetupStanding, Units } from "../../src/workflow/ports/units.js"
import { inheritedEnvironment } from "./scripted-environment.js"

/** A directory of the test's own. */
export const scratch = (prefix: string): string => mkdtempSync(join(tmpdir(), prefix))

/** An executable file at `path` holding `text`. */
export const executable = (path: string, text: string): string => {
  mkdirSync(join(path, ".."), { recursive: true })
  writeFileSync(path, text)
  chmodSync(path, 0o755)
  return path
}

/**
 * A job whose script writes its name to `<dir>/order` as it starts, waits for
 * `<dir>/go-<name>` where `gated`, prints `body`'s output, and exits with `code`.
 */
export const job = (
  dir: string,
  name: string,
  over: Partial<Job> & {
    readonly gated?: boolean
    readonly code?: number
    readonly body?: string
  } = {},
): [string, Job] => {
  const path = executable(
    join(dir, "jobs", `${name}.sh`),
    [
      "#!/bin/bash",
      `echo ${name} >> ${dir}/order`,
      over.gated === true ? `while [ ! -e ${dir}/go-${name} ]; do sleep 0.05; done` : "",
      over.body ?? `echo ${name} is ready`,
      `exit ${String(over.code ?? 0)}`,
      "",
    ].join("\n"),
  )
  return [
    name,
    {
      name,
      description: `the ${name} job`,
      triggers: over.triggers ?? [],
      warm: over.warm ?? false,
      priority: over.priority ?? false,
      needs: over.needs ?? [],
      timeoutSeconds: 60,
      ...(over.place === undefined ? {} : { place: over.place }),
      path,
    },
  ]
}

/** A tool whose install counts itself in `<dir>/installs` and leaves a `<name>` that says so. */
export const tool = (dir: string, name: string): [string, SandboxTool] => {
  const path = executable(
    join(dir, "tools", `${name}.sh`),
    [
      "#!/bin/bash",
      `echo x >> ${dir}/installs`,
      "sleep 0.3",
      `printf '#!/bin/sh\\necho installed ${name} "$@"\\n' > "$1/${name}"`,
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
      path,
    },
  ]
}

/**
 * A job script's lines installing `<checkout>/opt/<name>/bin/<program>`, which prints
 * `pinned <program> ran <first argument>`, and naming that directory in `ORKESTRA_PATH` as
 * a path relative to the checkout. With `<dir>/quiet-<name>` present they do neither.
 */
export const installing = (dir: string, name: string, program: string): string =>
  [
    `if [ ! -e ${dir}/quiet-${name} ]; then`,
    `  mkdir -p opt/${name}/bin`,
    `  printf '#!/bin/sh\\necho "pinned ${program} ran $1"\\n' > opt/${name}/bin/${program}`,
    `  chmod 755 opt/${name}/bin/${program}`,
    `  echo opt/${name}/bin >> "$ORKESTRA_PATH"`,
    "fi",
  ].join("\n")

/** Release a gated job. */
export const release = (dir: string, name: string): void =>
  writeFileSync(join(dir, `go-${name}`), "")

/** The names the jobs started in, in order. */
export const order = (dir: string): readonly string[] => {
  try {
    return readFileSync(join(dir, "order"), "utf8").trim().split("\n")
  } catch {
    return []
  }
}

/** A unit's status file's first line in a checkout. */
export const statusOf = (checkout: string, name: string): string => {
  try {
    return readFileSync(join(checkout, ".orkestra", ".units", name, "status"), "utf8").trim()
  } catch {
    return "absent"
  }
}

/** What a command printed and how it exited. */
export interface Ran {
  readonly code: number
  readonly stdout: string
  readonly stderr: string
}

/** `command` under `bash -c` in `cwd`, with `env` over the test's own environment. */
export const bash = (cwd: string, command: string, env: Readonly<Record<string, string>>) =>
  Effect.async<Ran>((resume) => {
    execFile(
      "bash",
      ["-c", command],
      { cwd, env: { ...process.env, ...env } },
      (error, stdout, stderr) => {
        const code = error === null ? 0 : typeof error.code === "number" ? error.code : 1
        resume(Effect.succeed({ code, stdout, stderr }))
      },
    )
  })

/** The checkout's shim directory first on PATH, as a turn on this machine finds it. */
export const shimmed = (checkout: string): Record<string, string> => ({
  PATH: `${join(checkout, ".orkestra", ".shims")}:${process.env["PATH"] ?? ""}`,
})

/** Every process unit refused, for a test that declares none. */
const noProcesses = Layer.succeed(HostedProcesses, {
  list: () => Effect.succeed([]),
  survey: () => Effect.die("not reached"),
  start: () => Effect.die("not reached"),
  restart: () => Effect.die("not reached"),
  stop: () => Effect.die("not reached"),
  stopAll: () => Effect.void,
  anyUp: Effect.succeed(false),
  turnEnv: () => Effect.succeed({}),
  reap: Effect.succeed([]),
})

/**
 * The adapter over real shells, with every port it uses — and `sandboxes`, where given, as
 * the runner's that it alone asks where a checkout is, so every spawn stays on this machine.
 * `processes` runs a process unit, and refuses every one where not given. `spawns` is the
 * `Process` the adapter spawns its own commands on; the check runner's is always the node one.
 */
export const unitsOverShells = (
  options: UnitsOptions,
  sandboxes: Layer.Layer<Sandboxes> | Layer.Layer<never> = Layer.empty,
  processes: Layer.Layer<HostedProcesses> = noProcesses,
  spawns: Layer.Layer<Process> = NodeProcessLayer,
) =>
  ShellUnitsLayer(options).pipe(
    Layer.provide(
      Layer.mergeAll(
        spawns,
        processes,
        sandboxes,
        ShellChecksLayer.pipe(
          Layer.provide(Layer.mergeAll(NodeProcessLayer, PubSubFeedLayer, inheritedEnvironment)),
        ),
      ),
    ),
  )

/**
 * A loopback server standing in for the engine's unit route: a POST to `/<trak>/units/<name>`
 * is the adapter's `request`, and every one is kept in `heard`. The first `lost` requests
 * are answered 503 and never reach the adapter, as one through a tunnel that was down.
 * Closed with the scope.
 */
export const unitRoute = (lost = 0) =>
  Effect.gen(function* () {
    const units = yield* Units
    const runtime = yield* Effect.runtime()
    const heard = yield* Ref.make<readonly string[]>([])
    const server = createServer((req, res) => {
      const [, trak, , name] = (req.url ?? "").split("/")
      const line = `${req.method ?? ""} ${name ?? ""} ${req.headers.authorization ?? ""}`
      const asked = Effect.flatMap(
        Ref.modify(heard, (h) => [h.length < lost, [...h, line]]),
        (dropped) =>
          dropped
            ? Effect.succeed("lost" as const)
            : units.request(TrakId.make(trak ?? ""), name ?? ""),
      )
      Runtime.runFork(runtime)(
        Effect.map(asked, (answer) => {
          res.statusCode = answer === "queued" ? 202 : answer === "lost" ? 503 : 404
          res.end()
        }),
      )
    })
    yield* Effect.acquireRelease(
      Effect.async<void>((resume) => {
        server.listen(0, "127.0.0.1", () => resume(Effect.void))
      }),
      () => Effect.sync(() => server.close()),
    )
    const address = server.address()
    const port = typeof address === "object" && address !== null ? address.port : 0
    return { base: `http://127.0.0.1:${String(port)}`, heard }
  })

/** Every event the adapter reported, in order. */
export const reports = Effect.map(Ref.make<readonly Event[]>([]), (events) => ({
  events,
  report: (event: Event) => Ref.update(events, (all) => [...all, event]),
}))

export const TRAK = TrakId.make("t1")

export const sources = (over: Partial<UnitSources>): UnitSources => ({
  jobs: new Map(),
  processes: new Map(),
  tools: new Map(),
  ...over,
})

/** Wait until `ready` holds, asking every 50 ms. */
export const until = (ready: () => boolean) =>
  Effect.repeat(Effect.sync(ready), {
    until: (held) => held,
    schedule: Schedule.spaced("50 millis"),
  })

/**
 * Run `body` over the adapter with an engine listening for shims at a loopback route, or
 * none where `listening` is false. The route loses the first `lost` requests.
 */
export const withUnits = <A, E>(
  listening: boolean,
  body: (base: {
    readonly route: Ref.Ref<readonly string[]> | undefined
  }) => Effect.Effect<A, E, Units>,
  lost = 0,
) => {
  const at = { base: "" }
  const layer = unitsOverShells({
    engine: listening ? (trak) => ({ url: `${at.base}/${trak}/units`, token: "tok" }) : undefined,
    toolsRoot: join(scratch("tools-"), "tools"),
  })
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        if (!listening) return yield* body({ route: undefined })
        const route = yield* unitRoute(lost)
        at.base = route.base
        return yield* body({ route: route.heard })
      }),
    ).pipe(Effect.provide(layer)),
  )
}

/** Prepare `checkout`'s units, keeping what they report; setup passed unless `setup` says. */
export const prepared = (
  checkout: string,
  src: UnitSources,
  trak = TRAK,
  passed: ReadonlySet<string> = new Set(),
  setup: SetupStanding = { at: "passed" },
) =>
  Effect.gen(function* () {
    const { events, report } = yield* reports
    yield* (yield* Units).prepare({ trak, cwd: checkout, sources: src, passed, setup, report })
    return events
  })
