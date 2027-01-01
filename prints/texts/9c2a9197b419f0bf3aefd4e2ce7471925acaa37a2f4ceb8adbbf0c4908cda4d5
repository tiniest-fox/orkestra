// `fixed_port:` through the supervisor: under a runner the script is handed the declared
// port and probed on it inside the sandbox, with no tunnel to this machine; anywhere else —
// no runner, or a trak its agent keeps on this machine — the start is refused unspawned.
//
// Over a Process fake that records each spawn and answers the in-sandbox probe itself, so
// nothing binds the real port 5432, which a local Postgres may hold.

import { Effect, Layer, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { Process, type ProcessSpec } from "../../src/agent/ports/process.js"
import { Lib } from "../../src/library/ports/library.js"
import type { HostedProcess } from "../../src/library/types/process.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { ShellHostedProcessesLayer } from "../../src/workflow/adapters/processes-shell.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { HostedProcesses, type HostedRun } from "../../src/workflow/ports/hosted-processes.js"
import { processFrames } from "../support/fake-servers.js"
import { library } from "../support/library.js"
import { inheritedEnvironment } from "../support/scripted-environment.js"

const TRAK = TrakId.make("fixed-trak")
const CWD = "/checkout"

const DB: HostedProcess = {
  name: "db",
  description: "the database",
  page: false,
  readySeconds: 5,
  needs: [],
  triggers: [],
  warm: false,
  priority: false,
  fixedPort: 5432,
  path: "/scripts/db.sh",
}

const unused = Effect.die("not reached by a hosted process's start")

/** Sandboxes that hold the trak's checkout or not, recording each port `expose` is asked for. */
const sandboxes = (holds: boolean, exposed: number[]): SandboxesShape => ({
  inUse: Effect.succeed(true),
  holds: () => Effect.succeed(holds),
  placeOf: () => Effect.succeed(undefined),
  project: Effect.succeed(undefined),
  create: () => unused,
  status: () => unused,
  idOf: () => Effect.succeed(undefined),
  list: unused,
  release: () => unused,
  kill: () => unused,
  expose: (_id, port) => {
    exposed.push(port)
    return Effect.succeed({ pid: 1, ended: Effect.never })
  },
  reach: () => unused,
  healthThrough: () => unused,
  transfer: () => unused,
  retried: () => unused,
  place: () => unused,
  write: () => unused,
  collect: () => unused,
  moveOut: () => unused,
  readInside: () => unused,
  stats: () => unused,
  copyHomeBack: () => Effect.void,
  copyHomeIn: () => unused,
  awake: () => unused,
  lost: () => unused,
  resuming: () => Effect.succeed(false),
  remakeWith: () => unused,
  stopIdleUnder: () => unused,
  waitingBy: () => unused,
  rebuild: () => unused,
  rebuildOf: () => unused,
  leftBehindTo: () => Effect.void,
  asWork: (work) => work,
  shell: () => unused,
})

/**
 * Every spawn, in order. The probe in the sandbox is the spawn without `$PORT`: it answers
 * at once, from `127.0.0.1`. The script's run never exits.
 */
const recordingProcess = (spawns: ProcessSpec[]) =>
  Layer.succeed(Process, {
    spawn: (spec) =>
      Effect.sync(() => {
        spawns.push(spec)
        const probe = spec.env["PORT"] === undefined
        return {
          pid: spawns.length + 1000,
          lines: probe ? Stream.make("127.0.0.1") : Stream.empty,
          exited: probe ? Effect.succeed({ code: 0, signal: undefined, stderr: "" }) : Effect.never,
          send: () => Effect.void,
          endInput: Effect.void,
        }
      }),
    isAlive: () => Effect.succeed(false),
    kill: () => Effect.void,
    startTime: (pid) => Effect.succeed(`started ${String(pid)}`),
    killExec: () => Effect.void,
  })

/** Start `db` at the trak, with `held` as the Sandboxes service or none at all. */
const startDb = async (held: SandboxesShape | undefined, spawns: ProcessSpec[]) => {
  const layer = ShellHostedProcessesLayer({ record: undefined }).pipe(
    Layer.provide(
      Layer.mergeAll(
        recordingProcess(spawns),
        inheritedEnvironment,
        processFrames().layer,
        Layer.succeed(Lib, library({ processes: new Map([[DB.name, DB]]) })),
        held === undefined ? Layer.empty : Layer.succeed(Sandboxes, held),
      ),
    ),
  )
  return Effect.runPromise(
    Effect.flatMap(HostedProcesses, (h) => h.start(TRAK, CWD, "db")).pipe(
      Effect.provide(layer),
      Effect.orDie,
    ),
  )
}

/** The refusal's port and whether its reason says why, or the state it reached instead. */
const refusal = (run: HostedRun) =>
  run.state._tag === "DidNotComeUp"
    ? {
        port: run.state.port,
        saysWhy: run.state.reason.includes("`fixed_port: 5432`, so it runs only under a runner"),
      }
    : { state: run.state._tag }

/** The state's tag, port and URL, or its tag alone where it has no URL. */
const reached = (run: HostedRun) =>
  run.state._tag === "Running"
    ? { tag: run.state._tag, port: run.state.port, url: run.state.url }
    : { tag: run.state._tag }

describe("a process that declares `fixed_port:`", () => {
  it("under a runner, is handed that port, probed on it in the sandbox, and not tunneled out", async () => {
    const spawns: ProcessSpec[] = []
    const exposed: number[] = []
    const run = await startDb(sandboxes(true, exposed), spawns)
    expect({
      state: reached(run),
      script: spawns.filter((s) => s.env["PORT"] !== undefined).map((s) => s.env["PORT"]),
      probedOn: spawns.filter((s) => s.env["PORT"] === undefined).map((s) => s.args[2]),
      exposed,
    }).toEqual({
      state: { tag: "Running", port: 5432, url: "http://127.0.0.1:5432/" },
      script: ["5432"],
      probedOn: ["5432"],
      exposed: [],
    })
  })

  it("with no runner, is refused unspawned, with a reason naming the port", async () => {
    const spawns: ProcessSpec[] = []
    const run = await startDb(undefined, spawns)
    expect({ refused: refusal(run), spawns: spawns.length }).toEqual({
      refused: {
        port: 5432,
        saysWhy: true,
      },
      spawns: 0,
    })
  })

  it("at a trak kept on the engine's machine under a runner, is refused the same way", async () => {
    const spawns: ProcessSpec[] = []
    const exposed: number[] = []
    const run = await startDb(sandboxes(false, exposed), spawns)
    expect({ refused: refusal(run), spawns: spawns.length, exposed }).toEqual({
      refused: {
        port: 5432,
        saysWhy: true,
      },
      spawns: 0,
      exposed: [],
    })
  })
})
