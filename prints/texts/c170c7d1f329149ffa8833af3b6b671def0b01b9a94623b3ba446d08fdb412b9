// The addresses a hosted process is handed beside `$PORT`: where each process it `needs:`
// answers, and — behind a page domain — the public address the host serves its page at.
//
// Over a Process fake that records each spawn's environment. On this machine each script
// listens at once on `127.0.0.1`, so the shipped probe decides it is up. In a sandbox the
// probe there answers from `::1` while the tunnel here listens on `127.0.0.1`, the case where
// a dependent's address differs from `state.url`.

import { createServer, type Server } from "node:net"
import { basename } from "node:path"
import { Effect, Layer, Stream } from "effect"
import { pageLabel } from "@orkestra/shared/page-host"
import { describe, expect, it } from "vitest"
import { Process } from "../../src/agent/ports/process.js"
import { Lib } from "../../src/library/ports/library.js"
import type { HostedProcess } from "../../src/library/types/process.js"
import { NoSandboxesLayer } from "../../src/workflow/adapters/sandboxes-none.js"
import { Sandboxes } from "../../src/vcs/ports/sandboxes.js"
import {
  type PagesAt,
  ShellHostedProcessesLayer,
} from "../../src/workflow/adapters/processes-shell.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { HostedProcesses } from "../../src/workflow/ports/hosted-processes.js"
import { processFrames } from "../support/fake-servers.js"
import { library } from "../support/library.js"
import { inheritedEnvironment } from "../support/scripted-environment.js"

const TRAK = TrakId.make("addressed-trak")
const CWD = "/checkout"
const PAGES: PagesAt = { domain: "pages.example.com", scheme: "https", project: "dewey" }

const declare = (name: string, more: Partial<HostedProcess> = {}): HostedProcess => ({
  name,
  description: `the ${name} process`,
  page: true,
  readySeconds: 5,
  needs: [],
  triggers: [],
  warm: false,
  priority: false,
  path: `/scripts/${name}.sh`,
  ...more,
})

const WEB = declare("web")
const GALLERY = declare("gallery", { needs: ["web"] })

const listening = (server: Server, port: number) =>
  Effect.async<void>((resume) => {
    server.listen({ port, host: "127.0.0.1" }, () => {
      resume(Effect.void)
    })
  })

/**
 * Each script's environment, by name. A script listens on its `$PORT` at once where
 * `listens`; the probe in a sandbox — the spawn without `$PORT` — prints `::1`.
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
        if (listens) {
          const server = createServer((socket) => socket.end())
          yield* Effect.addFinalizer(() => Effect.sync(() => server.close()))
          yield* listening(server, Number(port))
        }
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

/** Sandboxes holding the trak, whose tunnel for a port listens here on `127.0.0.1`. */
const tunneling = Layer.effect(
  Sandboxes,
  Effect.map(Sandboxes, (none) => ({
    ...none,
    holds: () => Effect.succeed(true),
    expose: (_id: string, port: number) =>
      Effect.gen(function* () {
        const server = createServer((socket) => socket.end())
        yield* Effect.addFinalizer(() => Effect.sync(() => server.close()))
        yield* listening(server, port)
        return { pid: 2, ended: Effect.never }
      }),
  })),
).pipe(Layer.provide(NoSandboxesLayer))

/**
 * Start `name` at `trak` among `declared`, and answer each spawned script's environment and
 * each run's `state.url`, by name.
 */
const started = async (
  declared: readonly HostedProcess[],
  name: string,
  options: {
    readonly pages?: PagesAt
    readonly trak?: TrakId | undefined
    readonly sandboxed?: boolean
  },
) => {
  const envs = new Map<string, Readonly<Record<string, string>>>()
  const sandboxed = options.sandboxed === true
  const layer = ShellHostedProcessesLayer({ record: undefined, pages: options.pages }).pipe(
    Layer.provide(
      Layer.mergeAll(
        recordingProcess(envs, !sandboxed),
        inheritedEnvironment,
        processFrames().layer,
        Layer.succeed(Lib, library({ processes: new Map(declared.map((p) => [p.name, p])) })),
        sandboxed ? tunneling : Layer.empty,
      ),
    ),
  )
  const trak = "trak" in options ? options.trak : TRAK
  return Effect.runPromise(
    Effect.gen(function* () {
      const h = yield* HostedProcesses
      yield* h.start(trak, CWD, name)
      const urls = new Map<string, string>()
      for (const run of yield* h.list(trak, CWD)) {
        if (run.state._tag === "Running") urls.set(run.name, run.state.url)
      }
      return { envs, urls }
    }).pipe(Effect.provide(layer), Effect.orDie),
  )
}

/** The variables an address was handed in, out of one script's environment. */
const hosted = (env: Readonly<Record<string, string>> | undefined) =>
  Object.fromEntries(Object.entries(env ?? {}).filter(([key]) => key.startsWith("HOSTED_")))

describe("a hosted process's public address", () => {
  it("is not handed with no page domain", async () => {
    const { envs } = await started([WEB], "web", {})
    expect(hosted(envs.get("web"))).toEqual({})
  })

  it("behind a page domain, is the label the host serves it at, over the host's scheme", async () => {
    const https = await started([WEB], "web", { pages: PAGES })
    const http = await started([WEB], "web", { pages: { ...PAGES, scheme: "http" } })
    expect([https, http].map(({ envs }) => envs.get("web")?.["HOSTED_PUBLIC_URL"])).toEqual([
      `https://${String(pageLabel("web", TRAK, "dewey"))}.pages.example.com`,
      `http://${String(pageLabel("web", TRAK, "dewey"))}.pages.example.com`,
    ])
  })

  it("on the project checkout, names the checkout as its trak", async () => {
    const { envs } = await started([WEB], "web", { pages: PAGES, trak: undefined })
    expect(envs.get("web")?.["HOSTED_PUBLIC_URL"]).toBe(
      "https://web--checkout--dewey.pages.example.com",
    )
  })

  it("is not handed where even the hashed label is too long for DNS", async () => {
    const long = declare("a-process-whose-name-alone-runs-past-a-dns-label-limit-x")
    const { envs } = await started([long], long.name, { pages: PAGES })
    expect({
      label: pageLabel(long.name, TRAK, PAGES.project),
      handed: hosted(envs.get(long.name)),
    }).toEqual({ label: undefined, handed: {} })
  })

  it("is not handed to a process that serves no page", async () => {
    const api = declare("api", { page: false })
    const { envs } = await started([api], "api", { pages: PAGES })
    expect(hosted(envs.get("api"))).toEqual({})
  })
})

describe("the addresses of what a hosted process needs", () => {
  it("on this machine, are each running need's `state.url`, and no public address without a page domain", async () => {
    const { envs, urls } = await started([WEB, GALLERY], "gallery", {})
    expect(hosted(envs.get("gallery"))).toEqual({ HOSTED_WEB_URL: urls.get("web") })
  })

  it("in a sandbox, are where the need answered inside it, not where its tunnel answered here", async () => {
    const { envs, urls } = await started([WEB, GALLERY], "gallery", { sandboxed: true })
    const port = envs.get("web")?.["PORT"] ?? ""
    expect({
      url: urls.get("web"),
      handed: hosted(envs.get("gallery")),
    }).toEqual({
      url: `http://127.0.0.1:${port}/`,
      handed: { HOSTED_WEB_URL: `http://[::1]:${port}/` },
    })
  })
})
