// The engine `serveEngine` runs, booted in this process with a scripted agent: its own boot,
// its own layers, a real socket on a free port, and real git in a throwaway project. For a
// theme about the boot itself — what runs before the first answer, and what waits after it.
//
// `scenario.ts` is the harness for everything else: a boot here costs a tenth of a second or
// more, and git's own time.

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Cause, Clock, Deferred, Effect, Exit, Fiber, Logger, Schedule, Schema } from "effect"
import { readDaemonRecord } from "../../src/app/discovery.js"
import { bootOf, type EngineEntry, programOf } from "../../src/app/serve-engine.js"
import { addOrigin, git, type Origin } from "./git.js"
import { type AgentLog, scriptedAgent, type Turn } from "./scripted-agent.js"

/** An agent a trak can start with, whose standing instructions say which version it is. */
const PROBE = ".orkestra/agents/probe.md"
export const probeSaying = (version: string): Readonly<Record<string, string>> => ({
  [PROBE]: `---\ndescription: Probes.\nmodel: haiku\npermission: write\nstart: true\noutput:\n  Summary: What was seen.\n---\n\nProbe version ${version}.\n`,
})
/** An agent file the loader refuses. */
export const brokenProbe: Readonly<Record<string, string>> = {
  [PROBE]: "---\ndescription: [unclosed\n---\n\nBody.\n",
}

export interface BootProject {
  /** The directory the engine is started in, cloned from nothing and pushed to `origin`. */
  readonly start: string
  readonly origin: Origin
  /** Where the cache checkout goes; nothing is there yet. */
  readonly cache: string
}

const write = (repo: string, files: Readonly<Record<string, string>>): void => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(repo, path, ".."), { recursive: true })
    writeFileSync(join(repo, path), text)
  }
  git(repo, "add", "-A")
}

/** A project with one commit, holding `source.txt` and the probe agent, both saying `v1`. */
export const bootProject = (): BootProject => {
  const start = mkdtempSync(join(tmpdir(), "orkestra-boot-"))
  git(start, "init", "--quiet", "--initial-branch=main")
  git(start, "config", "user.email", "test@example.com")
  git(start, "config", "user.name", "Test")
  write(start, { "source.txt": "v1\n", ...probeSaying("v1") })
  git(start, "commit", "--quiet", "-m", "v1")
  const cache = join(mkdtempSync(join(tmpdir(), "orkestra-boot-cache-")), "cache")
  return { start, origin: addOrigin(start), cache }
}

/** The cache checkout an earlier boot would have left, on `origin`'s commit now. */
export const withCache = (p: BootProject): BootProject => {
  git(p.start, "clone", "--quiet", p.origin.origin, p.cache)
  return p
}

/** Somebody else's commit of `files` on `origin`'s default branch. The commit. */
export const originMoves = (p: BootProject, files: Readonly<Record<string, string>>): string => {
  write(p.origin.elsewhere, files)
  git(p.origin.elsewhere, "commit", "--quiet", "-m", "moved")
  git(p.origin.elsewhere, "push", "--quiet", "origin", "main")
  return git(p.origin.elsewhere, "rev-parse", "HEAD")
}

/** Polls `read` until it answers something other than `undefined` or `false`. */
export const until = <A>(what: string, read: () => Promise<A | undefined | false>): Promise<A> =>
  Effect.runPromise(
    Effect.promise(read).pipe(
      Effect.flatMap((a) =>
        a === undefined || a === false
          ? Effect.fail(new Error(`never: ${what}`))
          : Effect.succeed(a),
      ),
      Effect.retry(Schedule.spaced("5 millis").pipe(Schedule.upTo("15 seconds"))),
    ),
  )

export interface BootOptions {
  /** The scripted agent's answers. */
  readonly turns?: readonly Turn[]
  /** Whether the engine's checkouts are under the project's cache checkout. */
  readonly cached?: boolean
  readonly update?: EngineEntry["update"]
  readonly drill?: boolean
  readonly clock?: Clock.Clock
}

export interface BootedEngine {
  readonly get: (path: string) => Promise<Response>
  readonly post: (path: string, body?: unknown) => Promise<Response>
  /** Every log line so far, each after its level. */
  readonly lines: readonly string[]
  readonly agent: () => Promise<AgentLog>
  /** Shut the engine down as a signal does, and wait until it has. */
  readonly stop: () => Promise<void>
}

/** Boot an engine on `p` and answer once it has announced its port. A boot that fails rejects. */
export const bootEngine = async (p: BootProject, o: BootOptions = {}): Promise<BootedEngine> => {
  const agent = await Effect.runPromise(scriptedAgent(o.turns ?? []))
  const booted = await Effect.runPromise(
    bootOf({
      argv: ["--dir", p.start],
      env: { ORKESTRA_API_PORT: "0" },
      seams: () => ({ provider: () => agent.layer }),
      ...(o.cached === true ? { store: () => Effect.succeed({ checkouts: p.cache }) } : {}),
      ...(o.update === undefined ? {} : { update: o.update }),
      ...(o.drill === undefined ? {} : { drill: o.drill }),
    }),
  )
  const lines: string[] = []
  const keeping = Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      const said = Array.isArray(message) ? message.join(" ") : String(message)
      lines.push(`${logLevel.label} ${said}`)
    }),
  )
  const fiber = Effect.runFork(
    programOf(booted, () => {}).pipe(
      Effect.provide(keeping),
      Effect.withClock(o.clock ?? Clock.make()),
    ),
  )
  const record = await until("the engine announced its port", async () => {
    const ended = fiber.unsafePoll()
    if (ended !== null && Exit.isFailure(ended)) throw new Error(Cause.pretty(ended.cause))
    return Effect.runPromise(readDaemonRecord(p.start))
  })
  const at = `http://127.0.0.1:${String(record.port)}`
  return {
    get: (path) => fetch(`${at}${path}`),
    post: (path, body = {}) =>
      fetch(`${at}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    lines,
    agent: () => Effect.runPromise(agent.log),
    stop: async () => {
      await Effect.runPromise(Fiber.interrupt(fiber))
    },
  }
}

/** An update that runs until the test ends it. */
export const gate = () => {
  const over = Effect.runSync(Deferred.make<void, Error>())
  return {
    update: () => Deferred.await(over),
    finish: () => Effect.runSync(Deferred.succeed(over, undefined)),
  }
}

const Created = Schema.Struct({ id: Schema.String })
/** The id a create answered `202` with. */
export const created = async (response: Response): Promise<string> => {
  if (response.status !== 202) throw new Error(`not created: ${String(response.status)}`)
  return Schema.decodeUnknownSync(Created)(await response.json()).id
}

const Seen = Schema.Struct({
  state: Schema.Struct({ _tag: Schema.String, gate: Schema.optional(Schema.Unknown) }),
})
/** The state the trak's page draws, and the gate it names. */
export const stateOf = async (engine: BootedEngine, id: string) =>
  Schema.decodeUnknownSync(Seen)(await (await engine.get(`/api/traks/${id}`)).json()).state
export const reaches = (engine: BootedEngine, id: string, tag: string) =>
  until(`${id} reached ${tag}`, async () => {
    const state = await stateOf(engine, id)
    return state._tag === tag && state
  })

const Rest = Schema.Struct({ awake: Schema.Array(Schema.String) })
/** What the rest report says keeps the engine awake. */
export const awake = async (engine: BootedEngine) =>
  Schema.decodeUnknownSync(Rest)(await (await engine.get("/api/rest")).json()).awake

/**
 * `bootEngine` for a test file, every engine it booted shut down by `stopAll` — whether or not
 * the test that booted it passed.
 */
export const engines = () => {
  const running: BootedEngine[] = []
  return {
    boot: async (p: BootProject, o: BootOptions = {}): Promise<BootedEngine> => {
      const engine = await bootEngine(p, o)
      running.push(engine)
      return engine
    },
    stopAll: async () => {
      await Promise.all(running.splice(0).map((engine) => engine.stop()))
    },
  }
}
