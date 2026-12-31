// Two engines for two projects, started as values in one process and each handed an environment: which
// project each one's routes name, and what a child of each kind of spawn finds in its
// environment. Every tool an engine runs is a script on the `PATH` it was handed, which writes
// down the environment it got. `process.env` holds a `claude` of its own as well, which writes
// down that it ran, so a spawn that looked there is seen and no real agent can start.
//
// The diagram parser spawns outside the Process port, from a file no `PATH` finds: what it is
// given is `test/contract/diagrams-mermaid.test.ts`'s.

import { execFile, execFileSync } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { promisify } from "node:util"
import { Effect, Ref, Stream } from "effect"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import type { Env } from "../../src/agent/ports/engine-env.js"
import { Provider } from "../../src/agent/ports/provider.js"
import { SessionId } from "../../src/agent/types/session.js"
import { PUBLIC_SEAMS } from "../../src/app/layers.js"
import { launchInTerminal, Openers, openersOn, type OpenersShape } from "../../src/app/openers.js"
import { apiRouter } from "../../src/app/server.js"
import type { Check } from "../../src/library/types/check.js"
import { Lib } from "../../src/library/ports/library.js"
import { Events } from "../../src/workflow/domain/event.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { Checks } from "../../src/workflow/ports/checks.js"
import { Environment } from "../../src/workflow/ports/environment.js"
import { HostedProcesses } from "../../src/workflow/ports/hosted-processes.js"
import { Store } from "../../src/workflow/ports/store.js"
import { serving } from "../support/http.js"
import { probe, started } from "../support/in-process.js"
import { seedLog } from "../support/seed.js"

const scratch = realpathSync(mkdtempSync(join(tmpdir(), "ork-envs-")))
const REAL_GIT = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim()

const script = (path: string, body: string): void => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, body)
  chmodSync(path, 0o755)
}

const header = (what: string) => `#!/bin/bash\n# ---\n# description: ${what}\n# ---\n`

interface Project {
  readonly root: string
  readonly env: Env
  /** One file per kind of spawn, holding every environment a child of that kind had. */
  readonly dumps: string
}

/** The project `name`, and the whole environment its engine is handed, `SHARED` saying `name`. */
const projectOf = (name: string): Project => {
  const root = join(scratch, name)
  const bin = join(scratch, `${name}-bin`)
  const dumps = join(scratch, `${name}-dumps`)
  mkdirSync(dumps)
  const dump = (kind: string) => `env >>'${join(dumps, kind)}'\n`
  script(join(bin, "claude"), `#!/bin/sh\n${dump("turn")}exit 1\n`)
  for (const tool of ["ps", "cat", "mkfifo"]) {
    script(join(bin, tool), `#!/bin/sh\n${dump(tool)}PATH=/usr/bin:/bin exec ${tool} "$@"\n`)
  }
  script(join(bin, "git"), `#!/bin/sh\n${dump("git")}exec '${REAL_GIT}' "$@"\n`)
  const own = join(root, ".orkestra")
  script(join(own, "checks", "look.sh"), `${header("A check.")}${dump("check")}`)
  script(join(own, "worktrees", "setup.sh"), `${header("Setup.")}${dump("setup")}`)
  script(join(own, "worktrees", "env.sh"), `${header("Env.")}${dump("env")}`)
  const server = `require("node:http").createServer((_, r) => r.end()).listen(process.env.PORT, "127.0.0.1")`
  script(
    join(own, "processes", `${name}-web.sh`),
    `${header("A server.")}${dump("process")}exec '${process.execPath}' -e '${server}'\n`,
  )
  execFileSync("git", ["init", "--quiet", "--initial-branch=main"], { cwd: root })
  execFileSync("git", ["add", "-A"], { cwd: root })
  execFileSync("git", ["commit", "--quiet", "-m", "initial"], { cwd: root })
  const kept = Object.entries(process.env).filter(
    ([key]) => key.startsWith("GIT_") || key === "NODE_OPTIONS" || key === "TMPDIR",
  )
  return {
    root,
    dumps,
    env: {
      ...Object.fromEntries(kept),
      PATH: `${bin}:/usr/local/bin:/usr/bin:/bin`,
      HOME: join(scratch, `${name}-home`),
      SHARED: name,
      ORKESTRA_SHARED: name,
      OPENAI_API_KEY: name,
    },
  }
}

const alpha = projectOf("alpha")
const beta = projectOf("beta")
const gamma = projectOf("gamma")
const strayRan = join(scratch, "stray-ran")

beforeAll(() => {
  const bin = join(scratch, "process-bin")
  script(join(bin, "claude"), `#!/bin/sh\ntouch '${strayRan}'\nexit 1\n`)
  vi.stubEnv("PATH", `${bin}:${process.env["PATH"] ?? ""}`)
  vi.stubEnv("SHARED", "process")
  vi.stubEnv("ONLY_PROCESS", "process")
})

afterAll(() => {
  vi.unstubAllEnvs()
})

const aTurn = (cwd: string) =>
  Effect.flatMap(Provider, (provider) =>
    provider
      .run({
        prompt: "hello",
        cwd,
        model: "haiku",
        effort: undefined,
        sessionId: SessionId.make("00000000-0000-4000-8000-000000000001"),
        toolAccess: "read-only",
        permission: "read",
        resumeFrom: undefined,
        inherited: false,
        brief: undefined,
        env: {},
      })
      .pipe(Stream.runDrain, Effect.exit),
  )

const present = (check: Check | undefined): Check => {
  if (check === undefined) throw new Error("the project's script was not loaded")
  return check
}

/** The project directory each press on the project checkout was opened at. */
const openedAt = Effect.gen(function* () {
  const at = yield* Ref.make<readonly string[]>([])
  const openers: OpenersShape = {
    list: Effect.succeed(undefined),
    choose: () => Effect.succeed("unknown"),
    openAt: (_kind, directory) =>
      Effect.as(
        Ref.update(at, (all) => [...all, directory]),
        "opened",
      ),
    runInTerminal: () => Effect.succeed("unsupported"),
  }
  const request = new Request("http://localhost/api/open", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "terminal" }),
  })
  yield* serving(apiRouter()).call(request).pipe(Effect.provideService(Openers, openers))
  return yield* Ref.get(at)
})

const json = (path: string) =>
  Effect.flatMap(serving(apiRouter()).call(new Request(`http://localhost${path}`)), (response) =>
    Effect.promise(() => ServerResponse.toWeb(response).text()),
  )

/** One spawn of each kind in the engine for `project`, and what its routes answer meanwhile. */
const worked = (project: Project, name: string) =>
  Effect.gen(function* () {
    const { root } = project
    yield* seedLog(yield* Store, TrakId.make(`${name}-trak`), [Events.trakCreated("A trak")])
    const library = yield* Lib
    const checks = yield* Checks
    yield* checks.run(present(library.checks.get("look")), root)
    yield* checks.run(present(library.setup), root)
    yield* aTurn(root)
    const web = yield* (yield* HostedProcesses).start(undefined, root, `${name}-web`)
    return {
      state: web.state._tag,
      engine: yield* (yield* Environment).engine,
      health: yield* json("/api/health"),
      traks: yield* json("/api/traks"),
      processes: yield* json("/api/processes"),
      opened: yield* openedAt,
    }
  })

/** What a project's engine answered `worked` with. */
interface Worked {
  readonly state: string
  readonly engine: Env
  readonly health: string
  readonly traks: string
  readonly processes: string
  readonly opened: readonly string[]
}

/** `worked` in an engine a host started as a value, and its health as a client reads it. */
const workedIn = async (project: Project, name: string) => {
  const engine = await started({
    project: project.root,
    env: project.env,
    // Spread as a host spreads them, so the public environment seam is one handed in.
    seams: () => ({ ...PUBLIC_SEAMS }),
    routes: probe(worked(project, name)),
  })
  const answer = await engine.get("/api/probe")
  return {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- the JSON `worked` answered
    ...(answer as Worked),
    answering: await engine.get("/api/health"),
    listed: JSON.stringify(await engine.get("/api/traks")),
    stop: engine.handle.stop,
  }
}

/** Each kind of spawn, with the lines its children's environments held for the watched names. */
const watchedIn = (project: Project) =>
  Object.fromEntries(
    readdirSync(project.dumps).map((kind) => [
      kind,
      [
        ...new Set(
          readFileSync(join(project.dumps, kind), "utf8")
            .split("\n")
            .filter((line) =>
              /^(?:SHARED|ONLY_PROCESS|ORKESTRA_SHARED|OPENAI_API_KEY)=/u.test(line),
            ),
        ),
      ],
    ]),
  )

/** `watchedIn` where every kind of spawn was made and each child held `line` alone. */
const eachHeld = (line: string) => ({
  check: [line],
  env: [line],
  git: [line],
  process: [line],
  ps: [line],
  setup: [line],
  turn: [line],
})

describe("two engines in one process, each handed an environment", () => {
  it("each name their own project, and hand every spawn their own values alone", async () => {
    const [a, b] = await Promise.all([workedIn(alpha, "alpha"), workedIn(beta, "beta")])
    await Promise.all([a.stop(), b.stop()])

    expect([a.state, b.state]).toEqual(["Running", "Running"])
    expect(JSON.parse(a.health)).toMatchObject({ cwd: alpha.root })
    expect(JSON.parse(b.health)).toMatchObject({ cwd: beta.root })
    expect(a.answering).toMatchObject({ cwd: alpha.root })
    expect(b.answering).toMatchObject({ cwd: beta.root })
    expect(a.listed).toContain("alpha-trak")
    expect(a.listed).not.toContain("beta-trak")
    expect(b.listed).toContain("beta-trak")
    expect(b.listed).not.toContain("alpha-trak")
    expect([a.opened, b.opened]).toEqual([[alpha.root], [beta.root]])
    expect(a.traks).toContain("alpha-trak")
    expect(a.traks).not.toContain("beta-trak")
    expect(b.traks).toContain("beta-trak")
    expect(b.traks).not.toContain("alpha-trak")
    expect(a.processes).toContain("alpha-web")
    expect(a.processes).not.toContain("beta-web")
    expect(b.processes).toContain("beta-web")
    expect(b.processes).not.toContain("alpha-web")

    // What the redaction and the MCP servers read is the handed one whole.
    expect(a.engine).toEqual(alpha.env)
    expect(b.engine).toEqual(beta.env)

    expect(watchedIn(alpha)).toEqual(eachHeld("SHARED=alpha"))
    expect(watchedIn(beta)).toEqual(eachHeld("SHARED=beta"))
    expect(existsSync(strayRan)).toBe(false)
  })
})

describe("the openers of an engine handed an environment", () => {
  it("hand every command they run the engine's own values, with nothing stripped", async () => {
    const engine = () => gamma.env
    // The scan walks up the process tree with `ps`; off macOS it finds no application.
    await Effect.runPromise(openersOn("darwin", engine).list)
    await launchInTerminal(
      async (launcher) => {
        await promisify(execFile)(launcher)
      },
      ["true"],
      {},
      gamma.root,
      10_000,
      engine,
    )
    const own = ["OPENAI_API_KEY=gamma", "ORKESTRA_SHARED=gamma", "SHARED=gamma"]
    const seen = watchedIn(gamma)
    expect(Object.keys(seen).toSorted()).toEqual(["cat", "mkfifo", "ps"])
    expect(Object.values(seen).map((lines) => lines.toSorted())).toEqual([own, own, own])
  })
})
