// Engines a host starts as values, several in this one process: starting, failing to start,
// stopping, ending by themselves, and where each one's lines go. What each one's children are
// handed is `engine-environments.test.ts`'s, a turn rejoined across a restart is
// `engine-restart.test.ts`'s, and an engine with a process of its own is
// `boot-refusal.test.ts`'s.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { connect } from "node:net"
import { join } from "node:path"
import * as HttpRouter from "@effect/platform/HttpRouter"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import { Deferred, Effect, FiberMap, Layer } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { EngineHandle } from "../../src/app/engine-handle.js"
import { MIGRATING } from "../../src/app/discovery.js"
import { Drives } from "../../src/app/drive.js"
import { type EngineSeams, PUBLIC_SEAMS } from "../../src/app/layers.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { Events } from "../../src/workflow/domain/event.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { Store } from "../../src/workflow/ports/store.js"
import { StoreHealth } from "../../src/workflow/ports/store-health.js"
import {
  begun,
  daemonRecord,
  emptyProject,
  envFor,
  type Given,
  portIsFree,
  probe,
  started as start,
} from "../support/in-process.js"
import { seedLog } from "../support/seed.js"
import { scriptedAgent, type Turn } from "../support/scripted-agent.js"

const open: EngineHandle[] = []

/** `start`, the engine stopped after its test whatever that test made of it. */
const started = async (given: Given) => {
  const engine = await start(given)
  open.push(engine.handle)
  return engine
}

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(open.splice(0).map((handle) => handle.stop()))
})

/** An engine beside the one a test is about, and that it still answers for its own project. */
const beside = async () => {
  const project = emptyProject("beside")
  const { get } = await started({ project })
  return async () => {
    expect(await get("/api/health")).toMatchObject({ cwd: project })
  }
}

/** `expect.stringContaining`, typed as what it is compared with. */
const holding = (text: string): unknown => expect.stringContaining(text)

/** Every write that reached this process's own output, by any of the ways one gets there. */
const processOutput = () => {
  const written: unknown[] = []
  const keep = (...args: unknown[]): boolean => {
    written.push(args[0])
    return true
  }
  vi.spyOn(process.stdout, "write").mockImplementation(keep)
  vi.spyOn(process.stderr, "write").mockImplementation(keep)
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation(keep)
  }
  return written
}

const scripted = (turns: readonly Turn[]): (() => Partial<EngineSeams>) => {
  const { layer } = Effect.runSync(scriptedAgent(turns))
  return () => ({ provider: () => layer })
}

/** An engine that has logged from a sweep it forked and from inside a turn it drove. */
const speaking = async (name: string, project: string) => {
  const said = await Effect.runPromise(Deferred.make<void>())
  const turn: Turn = {
    label: "speaks",
    when: () => true,
    reply: "",
    until: Effect.logWarning(`${name} in a turn\nits second line`).pipe(
      Effect.zipRight(Deferred.succeed(said, undefined)),
      Effect.asVoid,
    ),
  }
  const engine = await started({
    project,
    seams: scripted([turn]),
    actors: () => Effect.asVoid(Effect.forkScoped(Effect.logInfo(`${name} in a sweep`))),
    routes: probe(
      Effect.flatMap(Drives, (drives) =>
        drives.bear(TrakId.make(`${name}-trak`), () => Events.trakCreated("A trak")),
      ),
    ),
  })
  expect(await engine.get("/api/probe")).toBe("born")
  await Effect.runPromise(Deferred.await(said))
  return engine
}

describe("two engines in one process", () => {
  it("each print to the log they were handed, from any fiber, and never to the process", async () => {
    const roots = [emptyProject("alpha"), emptyProject("beta")] as const
    const written = processOutput()
    const [alpha, beta] = await Promise.all([
      speaking("alpha", roots[0]),
      speaking("beta", roots[1]),
    ])
    await Promise.all([alpha.handle.stop(), beta.handle.stop()])

    for (const [mine, other, name] of [
      [alpha.lines, beta.lines, "alpha"],
      [beta.lines, alpha.lines, "beta"],
    ] as const) {
      const all = mine.join("\n")
      expect(all).toContain("reap: no strays")
      expect(all).toContain("Listening on http://127.0.0.1:")
      expect(all).toContain("open: no ORKESTRA_PASSPHRASE set")
      expect(all).toContain(`${name} in a sweep`)
      expect(all).toContain(`${name} in a turn`)
      expect(mine.filter((line) => line.includes("\n"))).toEqual([])
      expect(other.join("\n")).not.toContain(`${name} in a`)
    }
    expect(written).toEqual([])
    // The file of warnings is the project's own, as it is for an engine with its own process.
    const kept = readFileSync(
      join(alpha.project, ".orkestra", ".database", "engine-log.jsonl"),
      "utf8",
    )
    expect(kept).toContain("alpha in a turn")
    expect(kept).not.toContain("beta in a turn")
  })
})

describe("an engine that moves file logs into its store as it boots", () => {
  it("says so to its own log as it goes", async () => {
    const project = emptyProject("migrates")
    const trak = join(project, ".orkestra", ".database", "traks", "old-trak")
    mkdirSync(trak, { recursive: true })
    writeFileSync(join(trak, "log.jsonl"), "{}\n")
    const written = processOutput()
    const { lines } = await started({ project })
    expect(lines[0]).toBe(MIGRATING)
    expect(lines.filter((line) => /^store: .*, \d+ of \d+$/u.test(line))).not.toEqual([])
    expect(lines.join("\n")).toContain("store: the files are set aside in")
    expect(written).toEqual([])
  })
})

/** Everything attached to this process, and what one engine must leave as it found it. */
const processState = () => ({
  listeners: Object.fromEntries(
    process.eventNames().map((name) => [String(name), process.listenerCount(name)]),
  ),
  exitCode: process.exitCode,
  cwd: process.cwd(),
  env: { ...process.env },
})

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** One request as its bytes on the wire. */
const asked = (method: string, path: string, headers: readonly string[] = []): string =>
  [`${method} ${path} HTTP/1.1`, "Host: localhost", ...headers, "", ""].join("\r\n")

/** `requests` on one connection that stays open: the first bytes answered, and its end. */
const heldOpen = (port: number, ...requests: readonly string[]) => {
  const socket = connect(port, "127.0.0.1")
  const closed = new Promise<void>((resolve) => {
    socket.once("close", () => {
      resolve()
    })
  })
  socket.on("error", () => {})
  const answered = new Promise<string>((resolve) => {
    socket.once("data", (chunk: Buffer) => {
      resolve(chunk.toString())
    })
  })
  socket.write(requests.join(""))
  return { answered, closed, leave: () => socket.destroy() }
}

describe("stopping an engine", () => {
  it.each([
    ["an event stream", []],
    ["a connection asked to upgrade", ["Connection: Upgrade", "Upgrade: websocket"]],
  ])("ends %s still open, frees the port, and leaves the other answering", async (_, headers) => {
    const others = await beside()
    const project = emptyProject("stops")
    const first = await started({ project })
    expect(daemonRecord(project)).toMatchObject({
      pid: process.pid,
      port: first.at.port,
      token: first.at.token,
      cwd: project,
    })
    const stream = heldOpen(first.at.port, asked("GET", "/api/stream", headers))
    expect(await stream.answered).toContain("200 OK")

    await first.handle.stop()
    await stream.closed
    expect(await first.handle.ended).toEqual({ _tag: "Stopped" })
    expect(await portIsFree(first.at.port)).toBe(true)
    expect(daemonRecord(project)).toBeUndefined()
    await first.handle.stop()
    await others()

    const again = await started({ project, port: first.at.port })
    expect(await again.get("/api/health")).toMatchObject({ cwd: project })
    expect(again.at.token).not.toBe(first.at.token)
    await others()
  })

  it("waits for a request's child that is slow to end on SIGTERM", async () => {
    const project = emptyProject("slow-child")
    const [pid, armed] = [join(project, "pid"), join(project, "armed")]
    const env = envFor(project)
    const bin = join(project, "bin")
    mkdirSync(bin)
    // Slow only once armed, so the boot's own git calls answer.
    writeFileSync(
      join(bin, "git"),
      `#!/bin/sh
export PATH='${env["PATH"] ?? ""}'
[ -e '${armed}' ] || exec git "$@"
trap '' TERM
echo $$ >'${pid}.new' && mv '${pid}.new' '${pid}'
sleep 1
`,
      { mode: 0o755 },
    )
    const engine = await started({ project, env: { ...env, PATH: `${bin}:${env["PATH"] ?? ""}` } })
    writeFileSync(armed, "")
    const request = heldOpen(engine.at.port, asked("GET", "/api/files"))
    await vi.waitFor(() => expect(existsSync(pid)).toBe(true), { timeout: 10_000 })
    const child = Number(readFileSync(pid, "utf8"))
    expect(isAlive(child)).toBe(true)

    await engine.handle.stop()
    expect(isAlive(child)).toBe(false)
    await request.closed
  })

  it("waits for a host route's append to land before the store closes", async () => {
    const project = emptyProject("late-append")
    const entered = Effect.runSync(Deferred.make<void>())
    const release = Effect.runSync(Deferred.make<void>())
    const written: string[] = []
    const append = Effect.gen(function* () {
      const store = yield* Store
      yield* Deferred.succeed(entered, undefined)
      yield* Deferred.await(release)
      const birth = [Events.trakCreated("A trak")]
      written.push((yield* Effect.exit(seedLog(store, TrakId.make("late"), birth)))._tag)
    }).pipe(Effect.uninterruptible)
    const engine = await started({ project, routes: probe(append) })
    const request = heldOpen(engine.at.port, asked("GET", "/api/probe"))
    await Effect.runPromise(Deferred.await(entered))

    const over = vi.fn<() => void>()
    void engine.handle.ended.then(over)
    const stopped = engine.handle.stop()
    await request.closed
    expect(await portIsFree(engine.at.port)).toBe(true)
    expect(over).not.toHaveBeenCalled()
    await Effect.runPromise(Deferred.succeed(release, undefined))
    await stopped
    expect(written).toEqual(["Success"])

    const again = await started({ project })
    expect(JSON.stringify(await again.get("/api/traks"))).toContain("late")
  })
})

/** A host's layer holding a map of fibers, a long timer a route starts in it, and what ended. */
const hostTimer = () => {
  const made = Effect.runSync(Deferred.make<FiberMap.FiberMap<string>>())
  const ended: string[] = []
  const layer = Layer.scopedDiscard(
    Effect.flatMap(FiberMap.make<string>(), (map) => Deferred.succeed(made, map)),
  )
  const timer = Effect.sleep("10 minutes").pipe(
    Effect.onInterrupt(() => Effect.sync(() => ended.push("timer"))),
  )
  const startTimer = Effect.flatMap(Deferred.await(made), (map) => FiberMap.run(map, "idle", timer))
  const seams = (): Partial<EngineSeams> => ({
    stores: (cwd, lib, proc) => Layer.merge(PUBLIC_SEAMS.stores(cwd, lib, proc), layer),
  })
  return { startTimer, seams, ended }
}

// The time limit is the assertion: a stop that waited for one of these timers, the shortest of
// them 30 seconds, would outlast it.
describe("stopping an engine with a timer that a request started", { timeout: 10_000 }, () => {
  it("does not wait for the one that keeps a trak's changes", async () => {
    const id = TrakId.make("read")
    const checkout = Effect.gen(function* () {
      const worktree = yield* (yield* Vcs).createWorktree(id)
      const born = [Events.trakCreated("A trak"), Events.worktreeReady(worktree)]
      yield* seedLog(yield* Store, id, born)
      writeFileSync(join(worktree.path, "new.ts"), "export const a = 1\n")
      return "made"
    })
    const engine = await started({ project: emptyProject("changes"), routes: probe(checkout) })
    expect(await engine.get("/api/probe")).toBe("made")
    expect(await engine.get(`/api/traks/${id}/changes?at=uncommitted&view=counts`)).toMatchObject({
      files: [{ path: "new.ts" }],
    })
    await engine.handle.stop()
    expect(await engine.handle.ended).toEqual({ _tag: "Stopped" })
  })

  it("does not wait for one in a host's own layer, and interrupts it", async () => {
    const { startTimer, seams, ended } = hostTimer()
    const routes = probe(Effect.as(startTimer, "answered"))
    const engine = await started({ project: emptyProject("timer"), seams, routes })
    expect(await engine.get("/api/probe")).toBe("answered")
    expect(ended).toEqual([])
    await engine.handle.stop()
    expect(ended).toEqual(["timer"])
  })

  it("waits for the finalizers of the request that started it, and not for the timer", async () => {
    const { startTimer, seams, ended } = hostTimer()
    const release = Effect.runSync(Deferred.make<void>())
    const finishing = Effect.map(Deferred.await(release), () => ended.push("request"))
    const work = Effect.gen(function* () {
      yield* Effect.addFinalizer(() => finishing)
      yield* startTimer
      return "answered"
    })
    const engine = await started({ project: emptyProject("both"), seams, routes: probe(work) })
    const request = heldOpen(engine.at.port, asked("GET", "/api/probe"))
    expect(await request.answered).toContain("200 OK")

    const over = vi.fn<() => void>()
    void engine.handle.ended.then(over)
    const stopped = engine.handle.stop()
    await request.closed
    expect(await portIsFree(engine.at.port)).toBe(true)
    expect(over).not.toHaveBeenCalled()
    expect(ended).toEqual([])
    await Effect.runPromise(Deferred.succeed(release, undefined))
    await stopped
    expect(ended).toEqual(["request", "timer"])
  })
})

/** A probe that ran, and whether its request-scope finalizer has. */
const finalized = () => {
  const [ran, over] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()]
  const work = Effect.gen(function* () {
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        over.resolve()
      }),
    )
    ran.resolve()
    return "answered"
  })
  return { work, ran: ran.promise, over: over.promise }
}

describe("a request whose answer nobody will read", () => {
  describe.each(["GET", "HEAD"])("a %s queued behind an event stream", (method) => {
    it("ends at a stop", async () => {
      const { work, ran, over } = finalized()
      const engine = await started({ project: emptyProject("queued"), routes: probe(work) })
      const requests = [asked("GET", "/api/stream"), asked(method, "/api/health")]
      const request = heldOpen(engine.at.port, ...requests, asked(method, "/api/probe"))
      await ran
      await engine.handle.stop()
      await over
      await request.closed
      expect(await engine.handle.ended).toEqual({ _tag: "Stopped" })
    })

    it("ends when the client leaves, and not only at a stop", async () => {
      const { work, ran, over } = finalized()
      const engine = await started({ project: emptyProject("left"), routes: probe(work) })
      const requests = [asked("GET", "/api/stream"), asked(method, "/api/health")]
      const request = heldOpen(engine.at.port, ...requests, asked(method, "/api/probe"))
      await ran
      request.leave()
      await over
      expect(await engine.get("/api/health")).toMatchObject({ cwd: engine.project })
      await engine.handle.stop()
    })
  })

  it("ends when the client leaves a form queued behind an event stream", async () => {
    const { work, ran, over } = finalized()
    const form = new FormData()
    form.set("field", "value")
    const routes = HttpRouter.empty.pipe(
      HttpRouter.get("/api/form", Effect.as(work, ServerResponse.formData(form))),
    )
    const engine = await started({ project: emptyProject("form"), routes })
    const request = heldOpen(engine.at.port, asked("GET", "/api/stream"), asked("GET", "/api/form"))
    await ran
    // Answered after the form is, so the form's response has ended and waits to be sent.
    await engine.get("/api/health")
    request.leave()
    await over
    await engine.handle.stop()
    expect(await engine.handle.ended).toEqual({ _tag: "Stopped" })
  })

  it.each([
    ["a HEAD", asked("HEAD", "/api/probe")],
    [
      "a HEAD asked to upgrade",
      asked("HEAD", "/api/probe", ["Connection: Upgrade", "Upgrade: websocket"]),
    ],
  ])("ends once its own work does, answered after the connection closed: %s", async (_, asks) => {
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const work = Effect.uninterruptible(
      Effect.promise(() => {
        entered.resolve()
        return release.promise
      }),
    )
    const engine = await started({ project: emptyProject("late"), routes: probe(work) })
    const request = heldOpen(engine.at.port, asks)
    await entered.promise
    const stopped = engine.handle.stop()
    await request.closed
    release.resolve()
    await stopped
    expect(await engine.handle.ended).toEqual({ _tag: "Stopped" })
  })
})

describe("stopping engines again and again", () => {
  it("leaves the process as it was, however often engines start and stop", async () => {
    const project = emptyProject("repeats")
    const before = processState()
    const cycle = async () => {
      const { handle } = await started({ project })
      expect(processState()).toEqual(before)
      await handle.stop()
    }
    await cycle()
    await cycle()
    await cycle()
    expect(processState()).toEqual(before)
  })
})

/** Never ends, and says once it was reached. */
const reached = () => {
  const at = Promise.withResolvers<void>()
  const held = Effect.zipRight(
    Effect.sync(() => {
      at.resolve()
    }),
    Effect.never,
  )
  return { held, at: at.promise }
}

describe("a start that does not reach an engine", () => {
  it("is refused with the boot's sentence", async () => {
    const others = await beside()
    const project = emptyProject("refused")
    writeFileSync(join(project, ".orkestra", "store.sh"), "#!/bin/bash\n")
    const { handle, lines } = await begun({ project })
    const end = await handle.ready
    expect(end).toEqual({
      _tag: "Refused",
      reason: holding(`refused: ${join(project, ".orkestra", "store.sh")} is a store file`),
    })
    expect(await handle.ended).toEqual(end)
    expect(lines).toEqual(["reason" in end ? end.reason : ""])
    await handle.stop()
    await others()
  })

  it("fails on an `.orkestra/` that will not load, saying which file", async () => {
    const others = await beside()
    const project = emptyProject("broken")
    mkdirSync(join(project, ".orkestra", "agents"))
    writeFileSync(join(project, ".orkestra", "agents", "odd.md"), "---\nno-such-key: 1\n---\n")
    const { handle, lines } = await begun({ project })
    expect(await handle.ready).toEqual({
      _tag: "Failed",
      reason: holding("odd"),
    })
    expect(lines.join("\n")).toContain("odd")
    await others()
  })

  it("is told a taken port from any other failure, and may take another", async () => {
    const others = await beside()
    const holder = await started({ project: emptyProject("holds") })
    const project = emptyProject("wants")
    const { handle, lines } = await begun({ project, port: holder.at.port })
    expect(await handle.ready).toEqual({
      _tag: "PortTaken",
      reason: holding("EADDRINUSE"),
    })
    expect(lines.join("\n")).toContain("EADDRINUSE")
    expect(daemonRecord(project)).toBeUndefined()
    expect(await holder.get("/api/health")).toMatchObject({ cwd: holder.project })
    const next = await started({ project })
    expect(await next.get("/api/health")).toMatchObject({ cwd: project })
    await others()
  })

  it.each([
    ["before anything is built", (held: Effect.Effect<never>) => ({ store: () => held })],
    ["once its port is bound", (held: Effect.Effect<never>) => ({ runnerLines: () => held })],
  ])("is stopped %s, and releases what it opened", async (_, hold) => {
    const others = await beside()
    const project = emptyProject("early")
    const { held, at } = reached()
    const { handle, port } = await begun({ project, ...hold(held) })
    await at
    await handle.stop()
    expect(await handle.ready).toEqual({ _tag: "Stopped" })
    expect(await handle.ended).toEqual({ _tag: "Stopped" })
    expect(await portIsFree(port)).toBe(true)
    expect(daemonRecord(project)).toBeUndefined()
    await others()
    const again = await started({ project, port })
    expect(await again.get("/api/health")).toMatchObject({ cwd: project })
  })

  it("is stopped in the turn it was started", async () => {
    const project = emptyProject("at-once")
    const { handle, port } = await begun({ project })
    await handle.stop()
    expect(await handle.ready).toEqual({ _tag: "Stopped" })
    expect(await portIsFree(port)).toBe(true)
  })
})

describe("an engine whose store ends", () => {
  it("says that it ended and why, and the other engine carries on", async () => {
    const others = await beside()
    const project = emptyProject("store-ends")
    const died = Effect.runSync(Deferred.make<string>())
    const health = Layer.succeed(StoreHealth, {
      status: Effect.succeed({ up: true }),
      ended: Deferred.await(died),
    })
    const { handle, lines, at } = await started({
      project,
      seams: () => ({
        stores: (cwd, lib, proc) => Layer.merge(PUBLIC_SEAMS.stores(cwd, lib, proc), health),
      }),
    })
    await Effect.runPromise(Deferred.succeed(died, "the store exited with 3"))
    const why = "the store exited with 3; the engine exits with it"
    expect(await handle.ended).toEqual({ _tag: "Failed", reason: holding(why) })
    expect(lines.join("\n")).toContain(why)
    expect(await portIsFree(at.port)).toBe(true)
    expect(daemonRecord(project)).toBeUndefined()
    await handle.stop()
    await others()
  })
})

describe("the host's update in an engine started as a value", () => {
  it("is handed its engine's project and environment, logs to it, and ends with a stop", async () => {
    const project = emptyProject("updating")
    const env = envFor(project)
    const handed = await Effect.runPromise(Deferred.make<unknown>())
    let ended = false
    const written = processOutput()
    const engine = await started({
      project,
      env,
      update: (at) =>
        Effect.logInfo("the update is running").pipe(
          Effect.zipRight(Deferred.succeed(handed, { project: at.project, env: at.env })),
          Effect.zipRight(Effect.never),
          Effect.onInterrupt(() =>
            Effect.sync(() => {
              ended = true
            }),
          ),
        ),
    })
    expect(await Effect.runPromise(Deferred.await(handed))).toEqual({ project, env })
    await engine.handle.stop()

    expect(ended).toBe(true)
    expect(engine.lines.join("\n")).toContain("the update is running")
    expect(written).toEqual([])
  })
})
