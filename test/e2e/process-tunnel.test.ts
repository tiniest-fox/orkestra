// The tunnel a sandboxed process's port is reached through: opened only once the sandbox
// runs, opened again where it is refused or ends, and gone once the run is.
//
// Over a Process and a Sandboxes fake that share one sandbox, which wakes when the test says.
// As under a runner, `spawn` returns while the sandbox is still waking, the probe there
// waits for the wake, and `expose` answers a pid for a tunnel the runner then refuses. A
// tunnel that opens really listens here, so the shipped dial decides that it answers.

import { mkdtempSync, readFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Deferred, Effect, Layer, Schedule, Schema, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { Process } from "../../src/agent/ports/process.js"
import { SpawnStage } from "../../src/agent/types/spawn-stage.js"
import { Lib } from "../../src/library/ports/library.js"
import type { HostedProcess } from "../../src/library/types/process.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import { ShellHostedProcessesLayer } from "../../src/workflow/adapters/processes-shell.js"
import { NoSandboxesLayer } from "../../src/workflow/adapters/sandboxes-none.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { HostedProcesses, type HostedRun } from "../../src/workflow/ports/hosted-processes.js"
import { settableClock } from "../support/clock.js"
import { processFrames } from "../support/fake-servers.js"
import { library } from "../support/library.js"
import { inheritedEnvironment } from "../support/scripted-environment.js"

const TRAK = TrakId.make("tunneled-trak")
const CWD = "/checkout"
const SCRIPT_PID = 1000
const REFUSED = "expose: the sandbox is not running"

const web = (readySeconds: number): HostedProcess => ({
  name: "web",
  description: "the web process",
  page: true,
  readySeconds,
  needs: [],
  triggers: [],
  warm: false,
  priority: false,
  path: "/scripts/web.sh",
})

/**
 * What one `expose` does: listen here, be refused once it has answered its pid, be refused
 * before it does, open and then end unheard, open and never listen, or never answer.
 */
type Expose = "opens" | "refused" | "fails" | "drops" | "silent" | "hangs"

/** One sandbox, and everything that happened in it and on its way out. */
interface Sandbox {
  readonly awake: Deferred.Deferred<void>
  /** Each tunnel asked for, and whether the sandbox was running when it was. */
  readonly asked: { readonly pid: number; readonly running: boolean }[]
  readonly tunnels: Set<number>
  readonly scripts: Set<number>
  /** How many times the project's probe found the sandbox not running. */
  foundStopped: number
}

const sandbox = (): Sandbox => ({
  awake: Effect.runSync(Deferred.make<void>()),
  asked: [],
  tunnels: new Set(),
  scripts: new Set(),
  foundStopped: 0,
})

const held = (set: Set<number>, pid: number) =>
  Effect.acquireRelease(
    Effect.sync(() => set.add(pid)),
    () => Effect.sync(() => set.delete(pid)),
  )

const listening = (port: number) =>
  Effect.acquireRelease(
    Effect.async<ReturnType<typeof createServer>>((resume) => {
      const server = createServer((socket) => socket.end())
      server.listen({ port, host: "127.0.0.1" }, () => {
        resume(Effect.succeed(server))
      })
    }),
    (server) => Effect.sync(() => server.close()),
  )

/** `wakesInSpawn`: the script's spawn returns only once the sandbox runs, as an ordinary one does. */
const processIn = (at: Sandbox, wakesInSpawn: boolean) =>
  Layer.succeed(Process, {
    spawn: (spec) =>
      Effect.gen(function* () {
        const plain = { send: () => Effect.void, endInput: Effect.void }
        if (spec.env["PORT"] !== undefined) {
          if (wakesInSpawn) {
            yield* spec.onStage?.(SpawnStage.Readying()) ?? Effect.void
            yield* Deferred.await(at.awake)
          }
          yield* held(at.scripts, SCRIPT_PID)
          return { ...plain, pid: SCRIPT_PID, lines: Stream.empty, exited: Effect.never }
        }
        const ended = { signal: undefined, stderr: "" }
        if (spec.ifRunning === true && !(yield* Deferred.isDone(at.awake))) {
          at.foundStopped += 1
          const exited = Effect.succeed({ ...ended, code: 1, stopped: true as const })
          return { ...plain, pid: 1, lines: Stream.empty, exited }
        }
        return {
          ...plain,
          pid: 1,
          lines: Stream.fromEffect(Effect.as(Deferred.await(at.awake), "127.0.0.1")),
          exited: Effect.succeed({ ...ended, code: 0 }),
        }
      }),
    isAlive: () => Effect.succeed(false),
    kill: () => Effect.void,
    startTime: (pid) => Effect.succeed(`started ${String(pid)}`),
    killExec: () => Effect.void,
  })

/** `expose` doing each of `script` in turn, its last for every call after — refused while asleep. */
const exposing =
  (at: Sandbox, script: readonly Expose[]): SandboxesShape["expose"] =>
  (_id, port) =>
    Effect.gen(function* () {
      const pid = 2001 + at.asked.length
      const running = yield* Deferred.isDone(at.awake)
      const does = running ? (script[at.asked.length] ?? script.at(-1)) : "refused"
      at.asked.push({ pid, running })
      if (does === "fails") return yield* new GitFailed({ op: "expose", reason: REFUSED })
      if (does === "hangs") return yield* Effect.never
      yield* held(at.tunnels, pid)
      if (does === "opens") yield* listening(port)
      const ended =
        does === "refused"
          ? Effect.succeed(REFUSED)
          : does === "drops"
            ? Effect.succeed("")
            : Effect.never
      return { pid, ended }
    })

/** Run `body` with the real supervisor over `at`, and the path of its pid record. */
const supervising = <A>(
  at: Sandbox,
  options: {
    readonly script: readonly Expose[]
    readonly readySeconds: number
    readonly wakesInSpawn?: boolean
  },
  body: (record: string) => Effect.Effect<A, unknown, HostedProcesses>,
): Promise<A> => {
  const record = join(mkdtempSync(join(tmpdir(), "orkestra-tunnel-")), "processes.json")
  const sandboxes = Layer.effect(
    Sandboxes,
    Effect.map(Sandboxes, (none) => ({
      ...none,
      holds: () => Effect.succeed(true),
      project: Effect.succeed({ trak: "project", path: CWD }),
      expose: exposing(at, options.script),
    })),
  ).pipe(Layer.provide(NoSandboxesLayer))
  const layer = ShellHostedProcessesLayer({ record }).pipe(
    Layer.provide(
      Layer.mergeAll(
        processIn(at, options.wakesInSpawn === true),
        inheritedEnvironment,
        processFrames().layer,
        Layer.succeed(Lib, library({ processes: new Map([["web", web(options.readySeconds)]]) })),
        sandboxes,
      ),
    ),
  )
  return Effect.runPromise(body(record).pipe(Effect.provide(layer), Effect.orDie))
}

const startAt = (trak: TrakId | undefined) =>
  Effect.flatMap(HostedProcesses, (h) => h.start(trak, CWD, "web"))

const start = startAt(TRAK)

const stateNow = Effect.flatMap(HostedProcesses, (h) =>
  Effect.map(h.list(TRAK, CWD), (runs) => runs[0]?.state),
)

const when = (done: () => boolean) =>
  Effect.repeat(Effect.sync(done), { until: Boolean, schedule: Schedule.spaced("5 millis") })

const startingNow = Effect.repeat(stateNow, {
  until: (state) => state?._tag === "Starting",
  schedule: Schedule.spaced("5 millis"),
})

const Recorded = Schema.parseJson(Schema.Array(Schema.Struct({ tunnel: Schema.Unknown })))

const tunnelsIn = (record: string): readonly unknown[] =>
  Schema.decodeUnknownSync(Recorded)(readFileSync(record, "utf8")).map((entry) => entry.tunnel)

const reasonOf = (run: HostedRun): string =>
  run.state._tag === "DidNotComeUp" ? run.state.reason : run.state._tag

describe("a sandbox that wakes after the process is spawned", () => {
  it("is asked for the port only once it runs, and the process comes up through the tunnel", async () => {
    const at = sandbox()
    const time = settableClock(Date.now())
    const run = await supervising(at, { script: ["opens"], readySeconds: 3 }, () =>
      Effect.gen(function* () {
        const starting = yield* Effect.fork(Effect.withClock(start, time.clock))
        yield* startingNow
        time.advance(8000)
        yield* Deferred.succeed(at.awake, undefined)
        return yield* Effect.flatten(starting.await)
      }),
    )
    expect({ state: run.state._tag, asked: at.asked }).toEqual({
      state: "Running",
      asked: [{ pid: 2001, running: true }],
    })
  })

  it("is asked again by the project's probe, which does not wait for a wake", async () => {
    const at = sandbox()
    const run = await supervising(at, { script: ["opens"], readySeconds: 3 }, () =>
      Effect.gen(function* () {
        const starting = yield* Effect.fork(startAt(undefined))
        yield* Effect.repeat(Effect.sleep("5 millis"), { until: () => at.foundStopped > 0 })
        yield* Deferred.succeed(at.awake, undefined)
        return yield* Effect.flatten(starting.await)
      }),
    )
    expect({ state: run.state._tag, asked: at.asked }).toEqual({
      state: "Running",
      asked: [{ pid: 2001, running: true }],
    })
  })
})

it("an ordinary start is `Starting`, and its ready clock begun, only after the wake", async () => {
  const at = sandbox()
  const time = settableClock(1000)
  const options = { script: ["opens"], readySeconds: 3, wakesInSpawn: true } as const
  const { before, run } = await supervising(at, options, () =>
    Effect.gen(function* () {
      const starting = yield* Effect.fork(Effect.withClock(start, time.clock))
      const waking = yield* Effect.repeat(stateNow, {
        until: (state) => state?._tag === "Preparing" && state.stage._tag === "Readying",
        schedule: Schedule.spaced("5 millis"),
      }).pipe(Effect.andThen(stateNow))
      time.advance(8000)
      yield* Deferred.succeed(at.awake, undefined)
      return { before: waking, run: yield* Effect.flatten(starting.await) }
    }),
  )
  expect({ waking: before?._tag, state: run.state }).toMatchObject({
    waking: "Preparing",
    state: { _tag: "Running", startedAt: 9000 },
  })
})

describe("a tunnel that does not open", () => {
  it.each(["refused", "fails", "drops"] as const)(
    "once (%s) is opened again, and the record names the one that is open",
    async (first) => {
      const at = sandbox()
      Effect.runSync(Deferred.succeed(at.awake, undefined))
      const seen = await supervising(at, { script: [first, "opens"], readySeconds: 10 }, (record) =>
        Effect.map(start, (run) => ({
          state: run.state._tag,
          recorded: tunnelsIn(record),
          open: [...at.tunnels],
        })),
      )
      expect(seen).toEqual({
        state: "Running",
        recorded: [{ pid: 2002, start: "started 2002" }],
        open: [2002],
      })
    },
  )

  it.each([
    ["refused", REFUSED],
    ["fails", REFUSED],
    ["drops", "the tunnel ended without saying why."],
    ["silent", "nothing answered through the tunnel."],
  ] as const)("ever (%s) fails the start for that, and leaves none", async (each, why) => {
    const at = sandbox()
    Effect.runSync(Deferred.succeed(at.awake, undefined))
    const seen = await supervising(at, { script: [each], readySeconds: 0.5 }, (record) =>
      Effect.map(start, (run) => ({
        reason: reasonOf(run),
        left: [...at.tunnels, ...at.scripts],
        recorded: tunnelsIn(record),
      })),
    )
    expect({ ...seen, reason: seen.reason.replace(/^Port \d+/, "Port N") }).toEqual({
      reason: `Port N could not be brought out of the sandbox in 0.5s, so it was stopped: ${why}`,
      left: [],
      recorded: [],
    })
  })
})

it.each([
  ["being opened", "hangs", 1],
  ["open and not answering yet", "silent", 1],
  ["being retried", "refused", 2],
] as const)(
  "a stop while the tunnel is %s leaves no tunnel and no process",
  async (_, each, asks) => {
    const at = sandbox()
    Effect.runSync(Deferred.succeed(at.awake, undefined))
    const seen = await supervising(at, { script: [each], readySeconds: 30 }, (record) =>
      Effect.gen(function* () {
        const starting = yield* Effect.fork(start)
        yield* when(() => at.asked.length >= asks)
        yield* Effect.flatMap(HostedProcesses, (h) => h.stop(TRAK, "web"))
        const left = [...at.tunnels, ...at.scripts]
        const run = yield* Effect.flatten(starting.await)
        return { state: run.state._tag, left, recorded: tunnelsIn(record) }
      }),
    )
    expect(seen).toEqual({ state: "Stopped", left: [], recorded: [] })
  },
)
