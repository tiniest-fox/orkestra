// The host's update at boot, and the hold on agent work until it and what follows it are over.
//
// The engine is the one `serveEngine` runs, over real git, because the subject is an order the
// boot decides: what answers before the update ends, and which commit and which agent file the
// work that waited runs on. Which turns wait is `boot-held-turns.test.ts`'s, and a turn rejoined
// during the hold is `rejoin.test.ts`'s, which holds a flow by hand.

import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { Effect, Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import type { SessionRequest } from "../../src/agent/types/session.js"
import {
  awake,
  type BootedEngine,
  bootProject,
  brokenProbe,
  created,
  engines,
  gate,
  originMoves,
  probeSaying,
  reaches,
  stateOf,
  until,
  withCache,
} from "../support/booted-engine.js"
import { gatedClock } from "../support/clock.js"
import { step } from "../support/flow.js"
import { git } from "../support/git.js"
import { reply } from "../support/scripted-agent.js"

const { boot, stopAll } = engines()
afterEach(stopAll)

const ON_DISK = "agent work starts on the files on disk"
const V2 = { "source.txt": "v2\n", ...probeSaying("v2") }

/** A trak opened on the probe, whose first turn needs no composer. */
const probe = async (engine: BootedEngine) =>
  created(await engine.post("/api/traks", { description: "Look.", agent: "probe" }))
const PROBED = step(0, "probe", reply.artifact("seen"))

const firstRequest = (engine: BootedEngine) =>
  until("a turn started", async () => (await engine.agent()).requests[0])
const sourceAt = (request: SessionRequest) => readFileSync(join(request.cwd, "source.txt"), "utf8")
const versionOf = (request: SessionRequest) =>
  /Probe version (v\d)/.exec(JSON.stringify(request))?.[1]

const worktrees = (repo: string): readonly string[] => {
  const dir = join(repo, ".orkestra", ".worktrees")
  return existsSync(dir) ? readdirSync(dir) : []
}
const warnings = (engine: BootedEngine) =>
  engine.lines.filter((line) => line.startsWith("WARN") && line.includes(ON_DISK))

describe("while the host's update runs", () => {
  it("answers reads and takes a new trak, makes no checkout, starts no agent, and shuts down", async () => {
    const p = bootProject()
    const engine = await boot(p, { turns: [PROBED], update: () => Effect.never })
    expect((await engine.get("/api/health")).status).toBe(200)
    const id = await probe(engine)
    expect(await stateOf(engine, id)).toMatchObject({ _tag: "Preparing" })
    expect(await (await engine.get("/api/traks")).text()).toContain(id)
    expect(await awake(engine)).toContain("boot")
    expect(worktrees(p.start)).toEqual([])
    expect((await engine.agent()).requests).toEqual([])
    await engine.stop()
    expect((await engine.agent()).requests).toEqual([])
    expect(warnings(engine)).toEqual([])
  })

  it("is awake for the update alone, with nothing waiting on it", async () => {
    const { update, finish } = gate()
    const engine = await boot(bootProject(), { update })
    const Passes = Schema.Struct({ github: Schema.Struct({ passes: Schema.Number }) })
    await until("the sweeps finished a pass", async () => {
      const report: unknown = await (await engine.get("/api/rest")).json()
      return Schema.decodeUnknownSync(Passes)(report).github.passes > 0
    })
    expect(await awake(engine)).toEqual(expect.arrayContaining(["boot"]))
    finish()
    await until("the engine is at rest", async () => (await awake(engine)).length === 0)
  })
})

describe("work held until the update ended", () => {
  it("starts from the commit fetched into the cache checkout, on that commit's agent file", async () => {
    const p = withCache(bootProject())
    const tip = originMoves(p, V2)
    const { update, finish } = gate()
    const engine = await boot(p, { turns: [PROBED], cached: true, update })
    // The cache is used as it stood: nothing was fetched before the first answer.
    expect(git(p.cache, "rev-parse", "origin/main")).not.toBe(tip)
    const id = await probe(engine)
    finish()
    const request = await firstRequest(engine)
    expect(sourceAt(request)).toBe("v2\n")
    expect(versionOf(request)).toBe("v2")
    await reaches(engine, id, "AwaitingHuman")
    expect(
      engine.lines.filter((l) => l.startsWith("INFO the host's update finished in ")),
    ).toHaveLength(1)
    expect(warnings(engine)).toEqual([])
  })

  it("starts from the commit the update itself moved a plain checkout to", async () => {
    const p = bootProject()
    originMoves(p, V2)
    const { update, finish } = gate()
    const pull = Effect.sync(() => {
      git(p.start, "pull", "--quiet", "--ff-only")
    })
    const engine = await boot(p, {
      turns: [PROBED],
      update: () => Effect.zipRight(update(), pull),
    })
    await probe(engine)
    finish()
    const request = await firstRequest(engine)
    expect(sourceAt(request)).toBe("v2\n")
    expect(versionOf(request)).toBe("v2")
  })

  it("starts on the files on disk after 60 seconds, though the update ignores its interruption", async () => {
    const clock = gatedClock(60_000)
    const { update, finish } = gate()
    const engine = await boot(bootProject(), {
      turns: [PROBED],
      update: () => Effect.uninterruptible(update()),
      clock: clock.clock,
    })
    const id = await probe(engine)
    expect(await stateOf(engine, id)).toMatchObject({ _tag: "Preparing" })
    clock.elapse()
    expect(versionOf(await firstRequest(engine))).toBe("v1")
    expect(warnings(engine)).toEqual([
      `WARN the host's update was still running after 60 s and is interrupted — ${ON_DISK}`,
    ])
    await reaches(engine, id, "AwaitingHuman")
    // Still going, whatever was asked of it, and the report says so.
    expect(await awake(engine)).toContain("action")
    finish()
  })
})

describe("an update that cannot finish its work", () => {
  it("that fails is logged with its reason, and the cache checkout is still fetched", async () => {
    const p = withCache(bootProject())
    originMoves(p, V2)
    const engine = await boot(p, {
      turns: [PROBED],
      cached: true,
      update: () => Effect.fail(new Error("the host said no")),
    })
    await probe(engine)
    const request = await firstRequest(engine)
    expect(sourceAt(request)).toBe("v2\n")
    expect(versionOf(request)).toBe("v2")
    expect(warnings(engine)).toEqual([
      `WARN the host's update failed: the host said no — ${ON_DISK}`,
    ])
  })

  it("whose fetch fails leaves work on the commit the cache checkout holds", async () => {
    const p = withCache(bootProject())
    git(p.cache, "remote", "set-url", "origin", join(p.origin.origin, "gone"))
    const engine = await boot(p, { turns: [PROBED], cached: true, update: () => Effect.void })
    await probe(engine)
    expect(versionOf(await firstRequest(engine))).toBe("v1")
    expect(warnings(engine)).toHaveLength(1)
    expect(warnings(engine)[0]).toContain("WARN the fetch of the cache checkout failed: ")
    expect((await engine.get("/api/health")).status).toBe(200)
  })

  it.each([true, false])(
    "that brings a `.orkestra/` which will not load leaves work on the files held (cache checkout: %s)",
    async (cached) => {
      const p = cached ? withCache(bootProject()) : bootProject()
      originMoves(p, { "source.txt": "v2\n", ...brokenProbe })
      const engine = await boot(p, {
        turns: [PROBED],
        cached,
        update: () => Effect.sync(() => void git(p.start, "pull", "--quiet", "--ff-only")),
      })
      await probe(engine)
      const request = await firstRequest(engine)
      expect(sourceAt(request)).toBe("v2\n")
      expect(versionOf(request)).toBe("v1")
      expect(warnings(engine)).toHaveLength(1)
      expect(warnings(engine)[0]).toMatch(
        /^WARN the read of \.orkestra\/ failed: .*agents\/probe\.md: invalid YAML/,
      )
      expect(engine.lines.filter((l) => l.includes("invalid YAML"))).toHaveLength(1)
      expect((await engine.get("/api/health")).status).toBe(200)
    },
  )
})

describe("an engine whose host hands over no update", () => {
  it("fetches the cache checkout before it answers, and holds nothing", async () => {
    const p = withCache(bootProject())
    const tip = originMoves(p, V2)
    const engine = await boot(p, { turns: [PROBED], cached: true })
    expect(git(p.cache, "rev-parse", "HEAD")).toBe(tip)
    await probe(engine)
    expect(versionOf(await firstRequest(engine))).toBe("v2")
    expect(engine.lines.filter((l) => l.includes("update"))).toEqual([])
  })

  it("does not boot where that fetch fails", async () => {
    const p = withCache(bootProject())
    git(p.cache, "remote", "set-url", "origin", join(p.origin.origin, "gone"))
    await expect(boot(p, { cached: true })).rejects.toThrow("fetch cache checkout")
  })
})

describe("a drill engine", () => {
  it("never runs the update, and holds nothing", async () => {
    let asked = 0
    const engine = await boot(bootProject(), {
      drill: true,
      update: () =>
        Effect.sync(() => {
          asked += 1
        }),
    })
    expect((await engine.get("/api/health")).status).toBe(200)
    await engine.stop()
    expect(asked).toBe(0)
    expect(engine.lines.filter((l) => l.includes("update"))).toEqual([])
  })
})
