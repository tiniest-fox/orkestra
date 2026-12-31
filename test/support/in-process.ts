// Engines a test starts as values, in its own process: a project of its own on disk, the whole
// environment it is handed, every line it prints, and a route that runs the test's own work
// over the engine's services.

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import * as HttpRouter from "@effect/platform/HttpRouter"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import { Effect, type Layer, type Scope } from "effect"
import type { Env } from "../../src/agent/ports/engine-env.js"
import type { EngineHandle, EngineStart } from "../../src/app/engine-handle.js"
import type { engineLayers } from "../../src/app/layers.js"
import { type InProcessEntry, startEngineInProcess } from "../../src/app/serve-engine.js"

/** Every service a host's own route may ask the engine for. */
type EngineServices = Layer.Layer.Success<ReturnType<typeof engineLayers>>

/** What a host's `/api/probe` answers: `work` run in the engine and the request's scope, as JSON. */
export const probe = <E>(
  work: Effect.Effect<unknown, E, EngineServices | Scope.Scope>,
): NonNullable<InProcessEntry["routes"]> =>
  HttpRouter.empty.pipe(
    HttpRouter.get(
      "/api/probe",
      Effect.flatMap(work, (answer) => ServerResponse.json(answer)),
    ),
  )

/** A git repository with an `.orkestra/` holding nothing, canonical as an engine names it. */
export const emptyProject = (name: string): string => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), `ork-in-${name}-`)))
  mkdirSync(join(root, ".orkestra"))
  execFileSync("git", ["init", "--quiet", "--initial-branch=main"], { cwd: root })
  execFileSync("git", ["commit", "--quiet", "--allow-empty", "-m", "initial"], { cwd: root })
  return root
}

/** The environment an engine for `root` is handed: what the test run pins, and a home of its own. */
export const envFor = (root: string): Env => ({
  ...Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        key.startsWith("GIT_") || key === "NODE_OPTIONS" || key === "TMPDIR" || key === "PATH",
    ),
  ),
  HOME: join(root, ".orkestra", "home"),
})

/** A port nothing listens on now. Something may take it first, which `started` tries past. */
const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const server = createServer()
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      const port = typeof address === "object" ? (address?.port ?? 0) : 0
      server.close(() => {
        resolve(port)
      })
    })
  })

export type Given = Partial<InProcessEntry> & Pick<InProcessEntry, "project">

/** A start, whatever comes of it, on a port nothing else listens on. */
export const begun = async (given: Given) => {
  const lines: string[] = []
  const port = given.port ?? (await freePort())
  const { project } = given
  const handle = startEngineInProcess({
    env: envFor(project),
    log: (line) => void lines.push(line),
    ...given,
    port,
  })
  return { handle, lines, port }
}

export interface Started {
  readonly project: string
  readonly handle: EngineHandle
  readonly at: Extract<EngineStart, { readonly _tag: "Ready" }>
  readonly lines: readonly string[]
  readonly get: (path: string) => Promise<unknown>
}

/** An engine that answers, tried on another port where something took the first. */
export const started = async (given: Given): Promise<Started> => {
  const { handle, lines } = await begun(given)
  const at = await handle.ready
  if (at._tag === "PortTaken" && given.port === undefined) return started(given)
  if (at._tag !== "Ready") throw new Error(`the engine did not start: ${JSON.stringify(at)}`)
  const get = async (path: string): Promise<unknown> => {
    const response = await fetch(`http://127.0.0.1:${String(at.port)}${path}`)
    if (!response.ok) throw new Error(`${path}: ${String(response.status)}`)
    return response.json()
  }
  return { project: given.project, handle, at, lines, get }
}

/** What the project's `daemon.json` holds, or `undefined` where there is none. */
export const daemonRecord = (project: string): unknown => {
  const path = join(project, ".orkestra", ".database", "daemon.json")
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined
}

/** Whether nothing listens on `port`. */
export const portIsFree = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const server = createServer()
    server.once("error", () => {
      resolve(false)
    })
    server.listen(port, "127.0.0.1", () => {
      server.close(() => {
        resolve(true)
      })
    })
  })
