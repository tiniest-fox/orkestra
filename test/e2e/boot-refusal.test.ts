// The engine's boot on SQLite: `pnpm serve` refuses a project still holding a store file an
// older engine read, and refuses `ORKESTRA_STORE` itself, since this engine opens no external
// store. Each refusal prints one sentence and exits before anything is built. Beside them, how
// that process ends otherwise: exiting 0 on a signal, and 1 on a port something else holds.

import { type ChildProcess, execFileSync, spawn } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vitest"
const TSX = import.meta.resolve("tsx")

const SERVE = new URL("../../src/serve.ts", import.meta.url).pathname
const RUNNER = new URL("../fixtures/runner/runner.sh", import.meta.url).pathname

const scratch = realpathSync(mkdtempSync(join(tmpdir(), "orkestra-boot-refusal-")))

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true })
})

/** An external store whose process is never started — the refusal comes first. */
const STORE_ENV: Readonly<Record<string, string>> = { ORKESTRA_STORE: "/bin/false" }

/** A project under `name`, with what each case leaves out. */
const projectWith = (
  name: string,
  has: { readonly storeFile?: boolean; readonly origin: boolean; readonly runner: boolean },
): string => {
  const root = join(scratch, name)
  mkdirSync(join(root, ".orkestra"), { recursive: true })
  if (has.storeFile === true) {
    writeFileSync(join(root, ".orkestra", "store.sh"), "#!/bin/bash\nexit 1\n")
    chmodSync(join(root, ".orkestra", "store.sh"), 0o755)
  }
  if (has.runner) copyFileSync(RUNNER, join(root, ".orkestra", "runner.sh"))
  execFileSync("git", ["init", "--quiet", "--initial-branch=main"], { cwd: root })
  if (has.origin) {
    execFileSync("git", ["remote", "add", "origin", join(scratch, "nowhere.git")], { cwd: root })
  }
  return root
}

/**
 * `pnpm serve` over `root`, with `more` in its environment: its exit code and everything it
 * printed. `heard` is handed all of it at each chunk, and the child to act on.
 */
const served = (
  root: string,
  more: Readonly<Record<string, string>>,
  heard: (said: string, child: ChildProcess) => void = () => {},
) =>
  new Promise<{
    readonly code: number | null
    readonly signal: string | undefined
    readonly said: string
  }>((resolve) => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: join(scratch, "home"),
      ORKESTRA_API_PORT: "0",
      ...more,
    }
    const child = spawn(process.execPath, ["--import", TSX, SERVE, "--dir", root], {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    })
    let said = ""
    const keep = (chunk: Buffer): void => {
      said += chunk.toString()
      heard(said, child)
    }
    child.stdout.on("data", keep)
    child.stderr.on("data", keep)
    child.once("close", (code, signal) => {
      resolve({ code, signal: signal ?? undefined, said })
    })
  })

describe("an engine booted on SQLite", () => {
  it("refuses a project still holding a store file an older engine read, in one sentence", async () => {
    const { code, said } = await served(
      projectWith("left", { storeFile: true, origin: true, runner: true }),
      {},
    )
    expect(code).toBe(1)
    const lines = said.split("\n").filter((line) => line.startsWith("refused: "))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain("is a store file, which no engine reads any more")
  }, 30_000)

  it("refuses ORKESTRA_STORE in one sentence, and opens no store", async () => {
    const root = projectWith("public", { origin: true, runner: true })
    const { code, said } = await served(root, STORE_ENV)
    expect(code).toBe(1)
    const lines = said.split("\n").filter((line) => line.startsWith("refused: "))
    expect(lines).toEqual([
      "refused: ORKESTRA_STORE names an external store, which only a hosted engine opens — this engine runs on SQLite. Unset ORKESTRA_STORE to boot.",
    ])
    expect(existsSync(join(root, ".orkestra", ".database"))).toBe(false)
  }, 30_000)
})

/** Printed last, once the engine answers. */
const ANSWERS = "open: no ORKESTRA_PASSPHRASE set"

describe("an engine with a process of its own", () => {
  it.each(["SIGTERM", "SIGINT"] as const)("stops and exits 0 on %s", async (sent) => {
    const root = projectWith(sent, { origin: false, runner: false })
    const record = join(root, ".orkestra", ".database", "daemon.json")
    let announced = false
    const { code, signal } = await served(root, {}, (said, child) => {
      if (announced || !said.includes(ANSWERS)) return
      announced = existsSync(record)
      child.kill(sent)
    })
    expect({ code, signal, announced }).toEqual({ code: 0, signal: undefined, announced: true })
    expect(existsSync(record)).toBe(false)
  })

  it("exits 1 naming the port where something else holds it", async () => {
    const holder = createServer()
    const port = await new Promise<number>((resolve) => {
      holder.listen(0, "127.0.0.1", () => {
        const address = holder.address()
        resolve(typeof address === "object" ? (address?.port ?? 0) : 0)
      })
    })
    const root = projectWith("taken", { origin: false, runner: false })
    const { code, said } = await served(root, { ORKESTRA_API_PORT: String(port) })
    holder.close()
    expect(code).toBe(1)
    expect(said).toContain(`listen EADDRINUSE: address already in use 127.0.0.1:${String(port)}`)
  })
})
