// How long `startEngine` waits for an engine to answer: the boot limit, unless the engine
// says it is migrating, and then for as long as it keeps printing. `test/support/fake-engine.ts`
// holds its bind back to stand in for a migration, and the limits are shortened to seconds.
// Beside it, what `startEngine` does when a child exits before it answers: a lost bind is
// searched again from the same pair — attaching when this project's own engine took it —
// and any other exit is reported.

import { rmSync } from "node:fs"
import { afterAll, describe, expect, it } from "vitest"
import {
  type Engine,
  type EngineLaunch,
  startEngine,
  stopEngine,
} from "../../src/supervisor/engine.js"
import { FAKE_LAUNCH, project } from "../support/host.js"

const roots: string[] = []

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

/** `startEngine` on a fresh project, the fake given `env`: the engine, or what it threw, and how long it took. */
const boot = async (
  env: Readonly<Record<string, string>>,
  limits: { readonly bootMs: number; readonly stallMs: number },
) => {
  const p = project("boot")
  roots.push(p.path)
  const began = Date.now()
  try {
    const engine = await startEngine(
      p.path,
      { ...FAKE_LAUNCH, env: { ...FAKE_LAUNCH.env, ...env } },
      limits,
    )
    return { engine, ms: Date.now() - began }
  } catch (e) {
    return { thrown: e instanceof Error ? e.message : String(e), ms: Date.now() - began }
  }
}

describe("an engine's boot", () => {
  it("is waited for past the boot limit while it migrates and prints progress", async () => {
    const booted = await boot(
      { FAKE_ENGINE_MIGRATING: "1", FAKE_ENGINE_PROGRESS_MS: "200", FAKE_ENGINE_HOLD_MS: "10000" },
      { bootMs: 5000, stallMs: 1500 },
    )
    expect(booted.thrown).toBeUndefined()
    expect(booted.ms).toBeGreaterThan(10_000)
    expect(booted.engine?.child?.exitCode).toBeNull()
    if (booted.engine !== undefined) await stopEngine(booted.engine)
  }, 30_000)

  it("fails one stall limit after the last line of a migration that stops printing", async () => {
    const booted = await boot(
      { FAKE_ENGINE_MIGRATING: "1", FAKE_ENGINE_HOLD_MS: "60000" },
      { bootMs: 20_000, stallMs: 1500 },
    )
    expect(booted.thrown).toMatch(/^the engine for .* did not answer on \d+\./u)
    expect(booted.ms).toBeLessThan(10_000)
  }, 30_000)

  it("fails at the boot limit where the engine prints but never says it migrates", async () => {
    const booted = await boot(
      { FAKE_ENGINE_PROGRESS_MS: "200", FAKE_ENGINE_HOLD_MS: "60000" },
      { bootMs: 1500, stallMs: 20_000 },
    )
    expect(booted.thrown).toMatch(/^the engine for .* did not answer on \d+\./u)
    expect(booted.ms).toBeLessThan(10_000)
  }, 30_000)

  it("tries the lost pair again when what took it between the probe and the bind has let go", async () => {
    // The first child loses the race on purpose and for real: it binds its port and then
    // binds it a second time, so Node's own listener refuses with `EADDRINUSE` exactly as
    // a child does whose port something else took after `pickPair` found it free. Its exit
    // frees the port, so the search from the same pair finds it free and boots there.
    const ports: number[] = []
    const loser = `const net = require("node:net"); const port = Number(process.env.ORKESTRA_API_PORT); net.createServer().listen(port, "127.0.0.1", () => net.createServer().listen(port, "127.0.0.1"))`
    const launch: EngineLaunch = {
      ...FAKE_LAUNCH,
      command: (root, port) => {
        ports.push(port)
        return ports.length === 1
          ? { file: process.execPath, args: ["-e", loser] }
          : FAKE_LAUNCH.command(root, port)
      },
    }
    const p = project("lost-bind")
    roots.push(p.path)
    const engine = await startEngine(p.path, launch)
    await stopEngine(engine)
    expect(ports).toHaveLength(2)
    expect(ports[1]).toBe(ports[0])
    expect(engine.child).toBeDefined()
    expect(engine.port).toBe(ports[0])
  }, 30_000)

  it("attaches to this project's own engine when it took the port between the probe and the bind", async () => {
    // A second caller starts the same project at the moment this one spawns: its engine
    // boots on the pair this caller chose. This caller's child waits until something
    // listens on its port and only then binds, so it loses to that engine every time.
    const ports: number[] = []
    let other: Promise<Engine> | undefined
    const loser = `const net = require("node:net"); const port = Number(process.env.ORKESTRA_API_PORT); const bindOnceTaken = () => { const probe = net.connect(port, "127.0.0.1"); probe.once("connect", () => { probe.destroy(); net.createServer().listen(port, "127.0.0.1") }); probe.once("error", () => setTimeout(bindOnceTaken, 50)) }; bindOnceTaken()`
    const launch: EngineLaunch = {
      ...FAKE_LAUNCH,
      command: (root, port) => {
        ports.push(port)
        other = startEngine(root, FAKE_LAUNCH)
        return { file: process.execPath, args: ["-e", loser] }
      },
    }
    const p = project("own-took")
    roots.push(p.path)
    const engine = await startEngine(p.path, launch)
    const winner = await other
    if (winner !== undefined) await stopEngine(winner)
    expect(ports).toHaveLength(1)
    expect(engine.child).toBeUndefined()
    expect(engine.port).toBe(ports[0])
    expect(winner?.child).toBeDefined()
    expect(winner?.port).toBe(ports[0])
  }, 30_000)

  it("reports any other exit before serving as it is, without trying another pair", async () => {
    const ports: number[] = []
    const launch: EngineLaunch = {
      ...FAKE_LAUNCH,
      command: (_root, port) => {
        ports.push(port)
        return { file: process.execPath, args: ["-e", "process.exit(3)"] }
      },
    }
    const p = project("exits")
    roots.push(p.path)
    const thrown = await startEngine(p.path, launch).then(
      () => undefined,
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    )
    expect(thrown).toMatch(/^the engine for .* exited with 3 before serving\./u)
    expect(ports).toHaveLength(1)
  }, 30_000)
})
