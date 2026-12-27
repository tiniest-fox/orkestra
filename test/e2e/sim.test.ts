// `pnpm sim` booted as the process script boots it, and read over HTTP: every seeded
// state where the catalog says it rests, presses that advance a trak through its own
// queue and on past it, and nothing written outside the temporary project. Beside it,
// `pnpm spike`, the other scripted entry: it exits 0 only at the reviewer's gate.

import { type ChildProcess, execFile, spawn } from "node:child_process"
import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { GoalDetailDto, GoalListDto } from "@orkestra/shared/dto/goals"
import { Schema } from "effect"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { SIM_TRAKS } from "../support/sim-states.js"

const SIM_ENTRY = new URL("../../src/sim.ts", import.meta.url).pathname
const SPIKE_ENTRY = new URL("../../src/main.ts", import.meta.url).pathname
const CHECKOUT = new URL("../..", import.meta.url).pathname.replace(/\/$/, "")
const TSX = import.meta.resolve("tsx")

interface Row {
  readonly id: string
  readonly state: {
    readonly _tag: string
    readonly step?: number
    readonly kind?: string
    readonly gate?: number
  }
  readonly running: boolean
}

/** Where each seeded trak rests, as the list route reports it. */
const EXPECTED: Readonly<Record<string, Row["state"]>> = {
  "sim-plan-gate": { _tag: "AwaitingProposal" },
  "sim-at-gate": { _tag: "AwaitingHuman", step: 1, kind: "approval" },
  "sim-questions": { _tag: "AwaitingHuman", step: 1, kind: "answers" },
  "sim-stuck": { _tag: "AwaitingHuman", step: 1, kind: "stuck" },
  "sim-check-running": { _tag: "CheckRunning", step: 1 },
  "sim-check-failed": { _tag: "AwaitingHuman", step: 1, kind: "checks" },
  "sim-second-step": { _tag: "AwaitingHuman", step: 2, kind: "approval" },
  "sim-finished": { _tag: "Finished" },
}

const goalsAt = async (base: string) =>
  Schema.decodeUnknownSync(GoalListDto)(await (await fetch(`${base}/api/goals`)).json()).goals

/** The waiting goal read and answered as a page does, with no credential to name a viewer. */
const declinedOnThePage = async (base: string): Promise<unknown> => {
  const id = (await goalsAt(base)).find((g) => g.state._tag === "AtGate")?.id ?? ""
  const detail = async (): Promise<unknown> => {
    const parsed: unknown = await (await fetch(`${base}/api/goals/${id}`)).json()
    return parsed
  }
  expect(await detail()).toMatchObject({ serverRequests: [{ server: "slack" }] })
  const answered = await fetch(`${base}/api/goals/${id}/act`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ _tag: "AnswerServer", connected: false }),
  })
  expect(answered.status).toBe(202)
  await expect
    .poll(detail, { timeout: 15_000 })
    .toMatchObject({ goal: { state: { _tag: "Watching" } } })
  const { serverRequests } = Schema.decodeUnknownSync(GoalDetailDto)(await detail())
  return serverRequests
}

describe("the simulated engine", () => {
  // Started somewhere empty, so a write that escaped the temporary project would land here.
  const cwd = mkdtempSync(join(tmpdir(), "orkestra-sim-cwd-"))
  let child: ChildProcess
  let base = ""
  let output = ""

  const json = async (path: string): Promise<unknown> => {
    const parsed: unknown = await (await fetch(`${base}${path}`)).json()
    return parsed
  }
  const rows = async (): Promise<readonly Row[]> => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- the wire's own shape, read back
    const list = (await json("/api/traks")) as { readonly traks: readonly Row[] } | readonly Row[]
    return "traks" in list ? list.traks : list
  }
  const rowOf = async (id: string): Promise<Row | undefined> =>
    (await rows()).find((r) => r.id === id)
  const until = async (id: string, done: (row: Row) => boolean): Promise<Row> => {
    for (let i = 0; i < 300; i += 1) {
      // oxlint-disable-next-line no-await-in-loop -- polling the drive a press started
      const row = await rowOf(id)
      if (row !== undefined && !row.running && done(row)) return row
      // oxlint-disable-next-line no-await-in-loop -- polling the drive a press started
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    throw new Error(
      `${id} never settled where expected; last read ${JSON.stringify(await rowOf(id))}`,
    )
  }
  // At the gate the list draws it at, as the trak page presses.
  const approve = async (id: string) =>
    fetch(`${base}/api/traks/${id}/act`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "approve", gate: (await rowOf(id))?.state.gate }),
    })

  beforeAll(async () => {
    // Port 0: the sim binds what the kernel picks and names it in its ready line.
    child = spawn(process.execPath, ["--import", TSX, SIM_ENTRY], {
      cwd,
      env: { ...process.env, PORT: "0" },
      stdio: ["ignore", "pipe", "pipe"],
    })
    await new Promise<void>((resolve, reject) => {
      const read = (chunk: Buffer): void => {
        output += chunk.toString()
        const ready = /sim: ready on (\S+)\//.exec(output)
        if (ready?.[1] === undefined) return
        base = ready[1]
        resolve()
      }
      child.stdout?.on("data", read)
      child.stderr?.on("data", read)
      child.once("exit", (code) => {
        reject(new Error(`pnpm sim exited ${String(code)} before it was ready:\n${output}`))
      })
    })
  }, 120_000)

  afterAll(() => {
    child.kill("SIGKILL")
    rmSync(cwd, { recursive: true, force: true })
  })

  it("rests every seeded trak where the catalog says, and each goal where it says", async () => {
    const seeded = Object.fromEntries(
      (await rows()).filter((r) => r.id.startsWith("sim-")).map((r) => [r.id, r.state] as const),
    )
    expect(Object.keys(EXPECTED).toSorted()).toEqual(SIM_TRAKS.map((t) => t.id).toSorted())
    // Matched rather than equal: a parked state also carries the log index of its gate.
    expect(seeded).toMatchObject(EXPECTED)

    const goals = await goalsAt(base)
    expect(
      Object.fromEntries(goals.map((g) => [g.title, [g.state, g.traks.length, g.planned]])),
    ).toEqual({
      "Announce the simulated release": [{ _tag: "AtGate", gate: "owner" }, 0, 0],
      "Ship the simulated goal": [{ _tag: "Watching" }, 1, 2],
    })
  })

  it("shows a page the request its goal waits on, and resumes the goal on the owner's answer", async () => {
    expect(await declinedOnThePage(base)).toMatchObject([{ server: "slack", connected: false }])
  })

  it("serves a temporary project, and writes nothing where it was started", async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- the wire's own shape, read back
    const health = (await json("/api/health")) as { readonly cwd: string }
    // Real paths both, since the engine reports its project canonical — `/tmp` is a link on macOS.
    expect(health.cwd.startsWith(join(realpathSync(tmpdir()), "orkestra-sim-"))).toBe(true)
    expect(health.cwd.startsWith(CHECKOUT)).toBe(false)
    expect(readdirSync(cwd)).toEqual([])
  })

  it("advances a trak through its own queue on Approve, and past it on the repeat", async () => {
    // Its queue held the plan and the build step's document, both spent by the seed: the
    // review step's turn is the first the repeat answers.
    expect((await approve("sim-at-gate")).status).toBe(202)
    const reviewing = await until("sim-at-gate", (r) => r.state.step === 2)
    expect(reviewing.state).toMatchObject({ _tag: "AwaitingHuman", step: 2, kind: "approval" })
    const detail = await (await fetch(`${base}/api/traks/sim-at-gate`)).text()
    expect(detail).toContain("At the gate: the ")
    expect(detail).toContain("Repeated: the ")
    expect(detail).toContain("the simulated `review` filed")

    expect((await approve("sim-at-gate")).status).toBe(202)
    expect((await until("sim-at-gate", (r) => r.state._tag === "Finished")).state).toEqual({
      _tag: "Finished",
    })
  })

  it("removes its temporary project when it is stopped", async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- the wire's own shape, read back
    const project = ((await json("/api/health")) as { readonly cwd: string }).cwd
    const exited = new Promise((resolve) => child.once("exit", resolve))
    child.kill("SIGTERM")
    await exited
    expect(existsSync(project)).toBe(false)
  })
})

describe("the spike", () => {
  it("parks at the reviewer's gate and exits 0", async () => {
    // A script it cannot follow — a proposal the composer contract refuses — fails the
    // trak, and the spike exits 1, which rejects here.
    const cwd = mkdtempSync(join(tmpdir(), "orkestra-spike-cwd-"))
    try {
      const { stdout } = await promisify(execFile)(
        process.execPath,
        ["--import", TSX, SPIKE_ENTRY],
        { cwd },
      )
      expect(stdout).toContain("final                  state=AwaitingHuman(2)")
      expect(readdirSync(cwd)).toEqual([])
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  })
})
