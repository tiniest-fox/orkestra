// A checkout's units over real shells: the shims the adapter writes, what a command that
// calls a trigger waits for and prints, a trigger two units list, the order units start in
// with more queued than can run — `priority: true` among them — a unit failing, no engine
// listening, a unit that waits for setup, and a tool installed once per machine.
//
// The adapter is the real one, on the node `Process` and the real check runner; a loopback
// server stands in for the engine's unit route, which the shims reach with `curl`.

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { Effect, Fiber, Ref, Schedule } from "effect"
import { describe, expect, it } from "vitest"
import type { Event } from "../../src/workflow/domain/event.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { Units } from "../../src/workflow/ports/units.js"
import {
  prepared,
  sources,
  TRAK,
  unitsOverShells,
  until,
  withUnits,
  bash,
  executable,
  installing,
  job,
  order,
  release,
  scratch,
  shimmed,
  statusOf,
  tool,
} from "../support/units.js"

const PATH_OF = (checkout: string, real: string) => ({
  PATH: `${join(checkout, ".orkestra", ".shims")}:${real}:${process.env["PATH"] ?? ""}`,
})

/** The tags and units of what the adapter reported. */
const told = (events: Ref.Ref<readonly Event[]>) =>
  Effect.map(Ref.get(events), (all) => all.map((e) => `${e._tag} ${"unit" in e ? e.unit : ""}`))

const COMMANDS =
  "ls >/dev/null && git log -1 >/dev/null 2>&1; git --version && (command -v rg >/dev/null && rg --version | head -1 || true) && echo done"

const warmStillInstalling = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const bundle = job(dir, "bundle", { warm: true, gated: true, triggers: ["ruby"] })
    yield* prepared(checkout, sources({ jobs: new Map([bundle]) }))
    yield* until(() => statusOf(checkout, "bundle") === "running")
    // A turn: the shim directory first on PATH.
    const turn = yield* bash(checkout, COMMANDS, shimmed(checkout))
    // A check: `BASH_ENV` puts it first, whatever PATH it was handed.
    const check = yield* bash(checkout, COMMANDS, {
      BASH_ENV: join(checkout, ".orkestra", ".units", "path.sh"),
    })
    expect([turn.code, check.code]).toEqual([0, 0])
    expect(turn.stdout).toContain("done")
    expect(check.stdout).toContain("done")
    expect(`${turn.stderr}${check.stderr}`).not.toContain("waiting for")
    // Still installing: neither command waited for it.
    expect(statusOf(checkout, "bundle")).toBe("running")
    release(dir, "bundle")
    yield* until(() => statusOf(checkout, "bundle") === "passed")
    return order(dir)
  })

const throughShebang = (dir: string, checkout: string, route: Ref.Ref<readonly string[]>) =>
  Effect.gen(function* () {
    const real = scratch("real-")
    executable(join(real, "fakeruby"), '#!/bin/sh\necho "fakeruby ran $1"\n')
    executable(join(checkout, "bin", "rspec"), "#!/usr/bin/env fakeruby\nputs 'spec'\n")
    const events = yield* prepared(
      checkout,
      sources({
        jobs: new Map([
          job(dir, "slow", { warm: true, gated: true }),
          job(dir, "gems", {}),
          job(dir, "ruby-ready", { triggers: ["fakeruby"], needs: ["gems"] }),
        ]),
      }),
    )
    expect(statusOf(checkout, "ruby-ready")).toBe("lazy")
    const ran = yield* bash(checkout, "./bin/rspec", PATH_OF(checkout, real))
    expect(ran).toMatchObject({ code: 0, stdout: "fakeruby ran ./bin/rspec\n" })
    expect(ran.stderr).toContain("waiting for ruby-ready (0 s so far)")
    // Its need first, and the warm job it did not call still running.
    expect(order(dir)).toEqual(["slow", "gems", "ruby-ready"])
    expect(statusOf(checkout, "slow")).toBe("running")
    expect(yield* Ref.get(route)).toEqual(["POST ruby-ready Bearer tok"])
    release(dir, "slow")
    return yield* told(events)
  })

const jumpsTheQueue = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const warm = ["w1", "w2", "w3", "w4"].map((n) => job(dir, n, { warm: true, gated: true }))
    const db = job(dir, "db", { triggers: ["fakepsql"] })
    yield* prepared(checkout, sources({ jobs: new Map([...warm, db]) }))
    yield* until(() => order(dir).length === 2)
    expect([statusOf(checkout, "w3"), statusOf(checkout, "db")]).toEqual(["queued", "lazy"])
    const waiting = yield* Effect.fork(bash(checkout, "fakepsql; true", shimmed(checkout)))
    yield* until(() => statusOf(checkout, "db") === "queued")
    release(dir, "w1")
    yield* until(() => statusOf(checkout, "db") === "passed")
    yield* waiting.await
    yield* until(() => order(dir).length === 4)
    expect(statusOf(checkout, "w4")).toBe("queued")
    for (const n of ["w2", "w3", "w4"]) release(dir, n)
    return order(dir).slice(0, 4)
  })

/** Two warm jobs that sort first, and a `priority: true` one that sorts last. */
const priorityFirst = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const warm = ["a1", "a2"].map((n) => job(dir, n, { warm: true, gated: true }))
    const ruby = job(dir, "z-ruby", { warm: true, priority: true, gated: true })
    yield* prepared(checkout, sources({ jobs: new Map([...warm, ruby]) }))
    yield* until(() => order(dir).length === 2)
    expect(statusOf(checkout, "a2")).toBe("queued")
    const started = [...order(dir)].sort()
    for (const n of ["a1", "a2", "z-ruby"]) release(dir, n)
    yield* until(() => statusOf(checkout, "a2") === "passed")
    return started
  })

/** A `priority: true` job that needs a lazy one, behind which two warm jobs sort first. */
const priorityNeeds = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const warm = ["a1", "a2"].map((n) => job(dir, n, { warm: true, gated: true }))
    const gems = job(dir, "gems", { gated: true })
    const ruby = job(dir, "z-ruby", { warm: true, priority: true, needs: ["gems"], gated: true })
    yield* prepared(checkout, sources({ jobs: new Map([...warm, gems, ruby]) }))
    yield* until(() => order(dir).length === 2)
    // `gems` took a slot; `z-ruby` waits on it, so `a1` took the other.
    expect([...order(dir)].sort()).toEqual(["a1", "gems"])
    expect([statusOf(checkout, "z-ruby"), statusOf(checkout, "a2")]).toEqual(["queued", "queued"])
    release(dir, "gems")
    // `z-ruby` took the slot `gems` freed, ahead of `a2`. Gated, it holds that slot while
    // this is read: an ungated one frees it soon after its `passed` is written, and `a2`'s
    // `running` lands only once the next pump takes the lock.
    yield* until(() => order(dir).length === 3)
    expect([statusOf(checkout, "z-ruby"), statusOf(checkout, "a2")]).toEqual(["running", "queued"])
    release(dir, "z-ruby")
    // The status is written before the script logs its start.
    yield* until(() => order(dir).length === 4)
    for (const n of ["a1", "a2"]) release(dir, n)
    return order(dir).slice(2)
  })

/** Three `priority: true` jobs, one still queued as a command calls a lazy job. */
const requestAheadOfPriority = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const first = ["p1", "p2", "p3"].map((n) =>
      job(dir, n, { warm: true, priority: true, gated: true }),
    )
    const db = job(dir, "db", { triggers: ["fakepsql"] })
    yield* prepared(checkout, sources({ jobs: new Map([...first, db]) }))
    yield* until(() => order(dir).length === 2)
    expect([statusOf(checkout, "p3"), statusOf(checkout, "db")]).toEqual(["queued", "lazy"])
    const waiting = yield* Effect.fork(bash(checkout, "fakepsql; true", shimmed(checkout)))
    yield* until(() => statusOf(checkout, "db") === "queued")
    release(dir, "p1")
    yield* until(() => statusOf(checkout, "db") === "passed")
    yield* waiting.await
    yield* until(() => order(dir).length === 4)
    for (const n of ["p2", "p3"]) release(dir, n)
    return order(dir).slice(2, 4)
  })

const failing = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const db = job(dir, "db", {
      triggers: ["fakepsql"],
      code: 3,
      body: "echo could not reach the database",
    })
    const events = yield* prepared(checkout, sources({ jobs: new Map([db]) }))
    const ran = yield* bash(checkout, "fakepsql -c 'select 1'", shimmed(checkout))
    expect(ran.code).not.toBe(0)
    expect(ran.stderr).toContain("db failed, so fakepsql did not run:")
    expect(ran.stderr).toContain("could not reach the database")
    return yield* told(events)
  })

const nobodyListening = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const real = scratch("real-")
    executable(join(real, "fakepsql"), '#!/bin/sh\necho "psql ran"\n')
    const lazy = job(dir, "a-lazy", { triggers: ["fakepsql"], gated: true })
    yield* prepared(
      checkout,
      sources({ jobs: new Map([lazy, job(dir, "b-warm", { warm: true })]) }),
    )
    yield* until(() => order(dir).length === 2)
    // Warm first, then lazy, each in name order.
    expect(order(dir)).toEqual(["b-warm", "a-lazy"])
    const waiting = yield* Effect.fork(
      bash(checkout, `touch ${dir}/called; fakepsql`, PATH_OF(checkout, real)),
    )
    // The unit cannot pass sooner than a status write after this, by which time the
    // shim has read it running and said so.
    yield* until(() => existsSync(join(dir, "called")))
    release(dir, "a-lazy")
    const ran = yield* Fiber.join(waiting)
    expect(ran).toMatchObject({ code: 0, stdout: "psql ran\n" })
    return ran.stderr
  })

const firstRequestLost = (dir: string, checkout: string, route: Ref.Ref<readonly string[]>) =>
  Effect.gen(function* () {
    yield* prepared(
      checkout,
      sources({ jobs: new Map([job(dir, "db", { triggers: ["fakepsql"] })]) }),
    )
    const ran = yield* bash(checkout, "fakepsql; echo after", shimmed(checkout))
    expect(ran).toMatchObject({ code: 0 })
    expect(ran.stdout).toContain("after")
    expect(order(dir)).toEqual(["db"])
    return yield* Ref.get(route)
  })

/**
 * Two engine lives over one checkout: `db` passes in the first, the checkout is made again,
 * and a second adapter — a restarted engine, holding nothing — prepares it from what the log
 * said passed. `kept` leaves the old unit state in place, as a checkout nobody remade does.
 */
const remadeAcrossARestart = (dir: string, kept: boolean) =>
  Effect.gen(function* () {
    const src = sources({ jobs: new Map([job(dir, "db", { triggers: ["fakepsql"] })]) })
    const first = scratch("checkout-")
    yield* prepared(first, src)
    yield* until(() => statusOf(first, "db") === "passed")
    const checkout = kept ? first : scratch("checkout-")
    const events = yield* Effect.provide(
      Effect.gen(function* () {
        const reported = yield* prepared(checkout, src, TRAK, new Set(["db"]))
        yield* bash(checkout, "fakepsql; true", shimmed(checkout))
        return reported
      }),
      unitsOverShells({ toolsRoot: join(scratch("tools-"), "tools") }),
    )
    return { told: yield* told(events), status: statusOf(checkout, "db") }
  })

/** `databases` and `ruby-ready`, both listing `fakerake`, with `over` on each. */
const twoForRake = (dir: string, over: Parameters<typeof job>[2] = {}) =>
  sources({
    jobs: new Map(
      ["databases", "ruby-ready"].map((n) => job(dir, n, { triggers: ["fakerake"], ...over })),
    ),
  })

/** Past this, a shim waiting since `ruby-ready` passed has printed its line at ten seconds. */
const PAST_TEN_SECONDS = "12 seconds"

const sharedTrigger = (dir: string, checkout: string, route: Ref.Ref<readonly string[]>) =>
  Effect.gen(function* () {
    const real = scratch("real-")
    executable(join(real, "fakerake"), '#!/bin/sh\necho "rake ran $1"\n')
    yield* prepared(checkout, twoForRake(dir, { gated: true }))
    const waiting = yield* Effect.fork(
      bash(checkout, "fakerake db:migrate", PATH_OF(checkout, real)),
    )
    yield* until(() => order(dir).length === 2)
    release(dir, "ruby-ready")
    yield* until(() => statusOf(checkout, "ruby-ready") === "passed")
    yield* Effect.sleep(PAST_TEN_SECONDS)
    // Still waiting on `databases`: the real command has not run.
    expect(waiting.unsafePoll()).toBeNull()
    release(dir, "databases")
    const ran = yield* Fiber.join(waiting)
    return { ran, heard: yield* Ref.get(route) }
  })

const oneFailsWhileOneRuns = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const broken = job(dir, "databases", {
      triggers: ["fakerake"],
      code: 3,
      body: "echo could not reach the database",
    })
    const running = job(dir, "ruby-ready", { triggers: ["fakerake"], gated: true })
    const events = yield* prepared(checkout, sources({ jobs: new Map([broken, running]) }))
    const ran = yield* bash(checkout, "fakerake db:migrate", shimmed(checkout))
    const status = statusOf(checkout, "ruby-ready")
    release(dir, "ruby-ready")
    // Each unit's status is written before its event is reported, so wait on the events.
    const reported = ["UnitFailed databases", "UnitPassed ruby-ready"]
    yield* Effect.repeat(told(events), {
      until: (tags) => reported.every((t) => tags.includes(t)),
      schedule: Schedule.spaced("50 millis"),
    })
    return { ran, status, told: yield* told(events) }
  })

const bothFailed = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    yield* prepared(checkout, twoForRake(dir, { code: 3, body: "echo broke" }))
    yield* until(() => ["databases", "ruby-ready"].every((n) => statusOf(checkout, n) === "failed"))
    return yield* bash(checkout, "fakerake db:migrate", shimmed(checkout))
  })

/** A checkout's `fakeruby` on PATH as the image has it, behind the checkout's shims. */
const imageRuby = (checkout: string) => {
  const real = scratch("real-")
  executable(join(real, "fakeruby"), '#!/bin/sh\necho "the image\'s fakeruby ran $1"\n')
  return PATH_OF(checkout, real)
}

/** What a check finds first on PATH, and what its `fakeruby` runs: `path.sh` sourced twice. */
const asACheck = (checkout: string, path: Readonly<Record<string, string>>) =>
  Effect.map(
    bash(checkout, '. "$BASH_ENV"; echo "$PATH"; fakeruby check', {
      ...path,
      BASH_ENV: join(checkout, ".orkestra", ".units", "path.sh"),
    }),
    (ran) => {
      const [line = "", ...rest] = ran.stdout.split("\n")
      return { path: line.split(":"), printed: rest.join("\n") }
    },
  )

const installedThenCalled = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const path = imageRuby(checkout)
    const ruby = job(dir, "ruby", {
      triggers: ["fakeruby"],
      body: installing(dir, "ruby", "fakeruby"),
    })
    yield* prepared(checkout, sources({ jobs: new Map([ruby]) }))
    // The shim waits for the job, and then finds what it named.
    const ran = yield* bash(checkout, "fakeruby x", path)
    const check = yield* asACheck(checkout, path)
    return { ran, check, first: yield* (yield* Units).firstOnPath(checkout) }
  })

/** `ruby` names its directory and fails, then runs again naming nothing and passes. */
const failedThenQuiet = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const path = imageRuby(checkout)
    const body = `${installing(dir, "ruby", "fakeruby")}\n[ -e ${dir}/again ] || exit 1`
    yield* prepared(
      checkout,
      sources({ jobs: new Map([job(dir, "ruby", { triggers: ["fakeruby"], body })]) }),
    )
    expect((yield* bash(checkout, "fakeruby x", path)).code).toBe(1)
    const units = yield* Units
    const whileFailed = yield* units.firstOnPath(checkout)
    writeFileSync(join(dir, "again"), "")
    writeFileSync(join(dir, "quiet-ruby"), "")
    yield* units.request(TRAK, "ruby")
    yield* until(() => statusOf(checkout, "ruby") === "passed")
    return {
      whileFailed,
      first: yield* units.firstOnPath(checkout),
      ran: yield* bash(checkout, "fakeruby x", path),
      check: yield* asACheck(checkout, path),
    }
  })

/**
 * `ruby` passes naming its directory; the checkout loses its unit state, as a remade one
 * does, and a restarted engine runs `ruby` again, which names nothing this time.
 */
const remadeQuiet = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const path = imageRuby(checkout)
    const src = sources({
      jobs: new Map([
        job(dir, "ruby", { triggers: ["fakeruby"], body: installing(dir, "ruby", "fakeruby") }),
      ]),
    })
    yield* prepared(checkout, src)
    yield* until(() => statusOf(checkout, "ruby") === "passed")
    rmSync(join(checkout, ".orkestra", ".units"), { recursive: true })
    writeFileSync(join(dir, "quiet-ruby"), "")
    return yield* Effect.provide(
      Effect.gen(function* () {
        yield* prepared(checkout, src, TRAK, new Set(["ruby"]))
        yield* until(() => statusOf(checkout, "ruby") === "passed")
        return {
          first: yield* (yield* Units).firstOnPath(checkout),
          ran: yield* bash(checkout, "fakeruby x", path),
          check: yield* asACheck(checkout, path),
        }
      }),
      unitsOverShells({ toolsRoot: join(scratch("tools-"), "tools") }),
    )
  })

/**
 * `setup.sh` run as the engine runs it beside the work: in the checkout, recording `setup`
 * in the order once it ends, and its ending told to the units. Held on `go-setup` where
 * `gated`; exits `code` after printing `said`.
 */
const setupScript = (dir: string, checkout: string, gated: boolean, code = 0, said = "") =>
  Effect.gen(function* () {
    const path = executable(
      join(dir, "setup.sh"),
      [
        "#!/bin/bash",
        gated ? `while [ ! -e ${dir}/go-setup ]; do sleep 0.05; done` : "",
        `echo setup >> ${dir}/order`,
        said === "" ? "" : `echo '${said}'`,
        `exit ${String(code)}`,
        "",
      ].join("\n"),
    )
    const units = yield* Units
    yield* units.setupMoved(TRAK, { at: "running" })
    const ran = yield* bash(checkout, path, {})
    yield* units.setupMoved(
      TRAK,
      ran.code === 0 ? { at: "passed" } : { at: "failed", output: ran.stdout },
    )
  })

/** `env-file` needs setup and `tests` needs `env-file`; `bundle` needs neither. All warm. */
const behindSetup = (dir: string) =>
  sources({
    jobs: new Map([
      job(dir, "bundle", { warm: true }),
      job(dir, "env-file", { warm: true, needs: ["setup"], triggers: ["fakeenv"] }),
      job(dir, "tests", { warm: true, needs: ["env-file"], triggers: ["faketest"] }),
    ]),
  })

const waitsForSetup = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    yield* prepared(checkout, behindSetup(dir), TRAK, new Set(), { at: "running" })
    const setup = yield* Effect.fork(setupScript(dir, checkout, true))
    yield* until(() => statusOf(checkout, "bundle") === "passed")
    expect([statusOf(checkout, "env-file"), statusOf(checkout, "tests")]).toEqual([
      "queued",
      "queued",
    ])
    release(dir, "setup")
    yield* Fiber.join(setup)
    yield* until(() => statusOf(checkout, "tests") === "passed")
    return order(dir)
  })

const setupFails = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const events = yield* prepared(checkout, behindSetup(dir), TRAK, new Set(), {
      at: "running",
    })
    // The order is the test's: `bundle` runs beside setup either way.
    yield* until(() => statusOf(checkout, "bundle") === "passed")
    yield* setupScript(dir, checkout, false, 1, "no lockfile")
    const env = yield* bash(checkout, "fakeenv", shimmed(checkout))
    const tests = yield* bash(checkout, "faketest", shimmed(checkout))
    // A request queues each again, and the failed setup fails it again before it starts.
    return { env, tests, order: order(dir), told: yield* told(events) }
  })

const setupRetried = (dir: string, checkout: string) =>
  Effect.gen(function* () {
    const events = yield* prepared(checkout, behindSetup(dir), TRAK, new Set(), {
      at: "running",
    })
    // The order is the test's: `bundle` runs beside setup either way.
    yield* until(() => statusOf(checkout, "bundle") === "passed")
    yield* setupScript(dir, checkout, false, 1, "no lockfile")
    yield* until(() => statusOf(checkout, "tests") === "failed")
    yield* setupScript(dir, checkout, false)
    // The status file is written before the run is reported, so wait for the report too.
    yield* Effect.repeat(told(events), {
      until: (now) => now.includes("UnitPassed tests"),
      schedule: Schedule.spaced("50 millis"),
    })
    return { order: order(dir), told: yield* told(events) }
  })

/** `rclone <word>` in the `i`th checkout, its shims first on PATH. */
const rclone = (checkouts: readonly string[], i: number, word: string) =>
  bash(checkouts[i] ?? "", `rclone ${word}`, shimmed(checkouts[i] ?? ""))

const racingInstalls = (dir: string, checkouts: readonly string[]) =>
  Effect.gen(function* () {
    const src = sources({ tools: new Map([tool(dir, "rclone")]) })
    for (const [i, c] of checkouts.entries()) yield* prepared(c, src, TrakId.make(`t${String(i)}`))
    const both = yield* Effect.all([rclone(checkouts, 0, "one"), rclone(checkouts, 1, "two")], {
      concurrency: 2,
    })
    expect(both.map((r) => r.stdout)).toEqual(["installed rclone one\n", "installed rclone two\n"])
    expect((yield* rclone(checkouts, 2, "three")).stdout).toBe("installed rclone three\n")
    return readFileSync(join(dir, "installs"), "utf8")
  })

describe("a checkout's units", () => {
  it("lets rg, git and ls run at once in a turn and in a check while a warm job installs", async () => {
    const ran = await withUnits(true, () =>
      warmStillInstalling(scratch("units-"), scratch("checkout-")),
    )
    expect(ran).toEqual(["bundle"])
  })

  it("makes a command through a shebang script wait for the trigger's unit and its needs", async () => {
    const route = Ref.unsafeMake<readonly string[]>([])
    const reported = await withUnits(true, (heard) =>
      throughShebang(scratch("units-"), scratch("checkout-"), heard.route ?? route),
    )
    expect(reported).toEqual([
      "UnitStarted slow",
      "UnitStarted gems",
      "UnitPassed gems",
      "UnitStarted ruby-ready",
      "UnitPassed ruby-ready",
    ])
  })

  it("starts a unit a command waits for ahead of warm units still queued", async () => {
    // `db` took the first free slot, and `w3` the one `db` freed.
    const started = await withUnits(true, () =>
      jumpsTheQueue(scratch("units-"), scratch("checkout-")),
    )
    expect(started).toEqual(["w1", "w2", "db", "w3"])
  })

  it("starts a `priority: true` unit in one of the first two slots, though its name sorts last", async () => {
    const started = await withUnits(true, () =>
      priorityFirst(scratch("units-"), scratch("checkout-")),
    )
    expect(started).toEqual(["a1", "z-ruby"])
  })

  it("starts a priority unit's needs ahead of other warm units, and the unit as they pass", async () => {
    const after = await withUnits(true, () =>
      priorityNeeds(scratch("units-"), scratch("checkout-")),
    )
    expect(after).toEqual(["z-ruby", "a2"])
  })

  it("starts a unit a command waits for ahead of priority units still queued", async () => {
    // `db` took the slot `p1` freed, ahead of `p3`.
    const next = await withUnits(true, () =>
      requestAheadOfPriority(scratch("units-"), scratch("checkout-")),
    )
    expect(next).toEqual(["db", "p3"])
  })

  it("fails the waiting command with the unit's output, and reports `UnitFailed`", async () => {
    const reported = await withUnits(true, () => failing(scratch("units-"), scratch("checkout-")))
    expect(reported).toEqual(["UnitStarted db", "UnitFailed db"])
  })

  it("with no engine listening, starts every unit in queue order and a shim only waits", async () => {
    const said = await withUnits(false, () =>
      nobodyListening(scratch("units-"), scratch("checkout-")),
    )
    expect(said).toContain("waiting for a-lazy (0 s so far)")
  })
})

describe("a trigger two units list", () => {
  it("asks for both, prints a line for each still pending, and runs once both passed", async () => {
    const route = Ref.unsafeMake<readonly string[]>([])
    const { ran, heard } = await withUnits(true, (r) =>
      sharedTrigger(scratch("units-"), scratch("checkout-"), r.route ?? route),
    )
    expect(ran).toMatchObject({ code: 0, stdout: "rake ran db:migrate\n" })
    expect(ran.stderr).toContain("waiting for databases (0 s so far)")
    expect(ran.stderr).toContain("waiting for ruby-ready (0 s so far)")
    expect(ran.stderr).toContain("waiting for databases (10 s so far)")
    // `ruby-ready` passed long before ten seconds, so it dropped out of the lines.
    expect(ran.stderr).not.toContain("waiting for ruby-ready (10 s so far)")
    expect([...new Set(heard)].toSorted()).toEqual([
      "POST databases Bearer tok",
      "POST ruby-ready Bearer tok",
    ])
  }, 30_000)

  it("fails at the first failed unit, with its output, while the other still runs", async () => {
    const after = await withUnits(true, () =>
      oneFailsWhileOneRuns(scratch("units-"), scratch("checkout-")),
    )
    expect(after.status).toBe("running")
    expect(after.ran.code).toBe(1)
    expect(after.ran.stdout).toBe("")
    expect(after.ran.stderr).toContain(
      "databases failed, so fakerake did not run:\ncould not reach the database\n",
    )
    expect(after.ran.stderr).not.toContain("ruby-ready failed")
    expect(after.told).toContain("UnitFailed databases")
    expect(after.told).toContain("UnitPassed ruby-ready")
  })

  it("shows every unit failed by the time it looks, in the trigger's order", async () => {
    const ran = await withUnits(false, () => bothFailed(scratch("units-"), scratch("checkout-")))
    expect(ran.code).toBe(1)
    expect(ran.stderr).toBe(
      "databases failed, so fakerake did not run:\nbroke\nruby-ready failed, so fakerake did not run:\nbroke\n",
    )
  })
})

describe("a shim's request", () => {
  it("is made again while its unit stands lazy, so a request the engine never heard is not the end", async () => {
    const route = Ref.unsafeMake<readonly string[]>([])
    const heard = await withUnits(
      true,
      (r) => firstRequestLost(scratch("units-"), scratch("checkout-"), r.route ?? route),
      1,
    )
    // The lost one, then the one that queued `db`, and none once it moved.
    expect(heard).toEqual(["POST db Bearer tok", "POST db Bearer tok"])
  })
})

describe("a checkout made again", () => {
  it("runs every unit afresh across a restart, and says so on the log", async () => {
    const after = await withUnits(false, () => remadeAcrossARestart(scratch("units-"), false))
    expect(after.told).toEqual(["CheckoutRemade ", "UnitStarted db", "UnitPassed db"])
    expect(after.status).toBe("passed")
  })

  it("keeps what passed in a checkout that was not made again", async () => {
    const after = await withUnits(false, () => remadeAcrossARestart(scratch("units-"), true))
    expect(after.told).toEqual([])
    expect(after.status).toBe("passed")
  })
})

describe("a job that names what it installed", () => {
  it("has every shim and every check run the installed program, not the one already on PATH", async () => {
    const checkout = scratch("checkout-")
    const shims = join(checkout, ".orkestra", ".shims")
    const pinned = join(checkout, "opt", "ruby", "bin")
    const after = await withUnits(true, () => installedThenCalled(scratch("units-"), checkout))
    expect(after.ran).toMatchObject({ code: 0, stdout: "pinned fakeruby ran x\n" })
    expect(after.ran.stderr).toContain("waiting for ruby")
    // Directly behind the shims, once however often `path.sh` is sourced.
    expect(after.check.path.slice(0, 2)).toEqual([shims, pinned])
    expect(after.check.path.filter((d) => d === pinned)).toHaveLength(1)
    expect(after.check.printed).toBe("pinned fakeruby ran check\n")
    expect(after.first).toEqual([shims, pinned])
  })

  it("leaves nothing an earlier run named once it ran again naming nothing", async () => {
    const checkout = scratch("checkout-")
    const shims = join(checkout, ".orkestra", ".shims")
    const after = await withUnits(true, () => failedThenQuiet(scratch("units-"), checkout))
    // A failed job's directories are never searched.
    expect(after.whileFailed).toEqual([shims])
    expect(after.first).toEqual([shims])
    expect(after.ran.stdout).toBe("the image's fakeruby ran x\n")
    expect(after.check.path).not.toContain(join(checkout, "opt", "ruby", "bin"))
    expect(after.check.printed).toBe("the image's fakeruby ran check\n")
  })

  it("leaves nothing an earlier run named once the checkout was made again", async () => {
    const checkout = scratch("checkout-")
    const after = await withUnits(false, () => remadeQuiet(scratch("units-"), checkout))
    expect(after.first).toEqual([join(checkout, ".orkestra", ".shims")])
    expect(after.ran.stdout).toBe("the image's fakeruby ran x\n")
    expect(after.check.printed).toBe("the image's fakeruby ran check\n")
  })
})

describe("a unit that needs setup", () => {
  it("starts only once setup.sh passes, while a warm unit without the need starts beside it", async () => {
    const started = await withUnits(true, () =>
      waitsForSetup(scratch("units-"), scratch("checkout-")),
    )
    expect(started).toEqual(["bundle", "setup", "env-file", "tests"])
  })

  it("never runs where setup.sh failed, and its shim says why, as does the shim of what needs it", async () => {
    const after = await withUnits(true, () => setupFails(scratch("units-"), scratch("checkout-")))
    expect(after.env.code).toBe(1)
    expect(after.env.stderr).toContain(
      "env-file failed, so fakeenv did not run:\nenv-file waits for setup.sh, which failed:\nno lockfile",
    )
    expect(after.tests.code).toBe(1)
    expect(after.tests.stderr).toContain(
      "tests failed, so faketest did not run:\ntests needs env-file, which failed:\nenv-file waits for setup.sh, which failed:\nno lockfile",
    )
    expect(after.order).toEqual(["bundle", "setup"])
    expect(after.told).toEqual(["UnitStarted bundle", "UnitPassed bundle"])
  })

  it("runs once a failed setup.sh is retried and passes, with no trigger called", async () => {
    const after = await withUnits(true, () => setupRetried(scratch("units-"), scratch("checkout-")))
    expect(after.order).toEqual(["bundle", "setup", "setup", "env-file", "tests"])
    expect(after.told.slice(-4)).toEqual([
      "UnitStarted env-file",
      "UnitPassed env-file",
      "UnitStarted tests",
      "UnitPassed tests",
    ])
  })
})

describe("a tool", () => {
  it("installs once per machine, for two checkouts racing and a third that comes later", async () => {
    const checkouts = [scratch("checkout-"), scratch("checkout-"), scratch("checkout-")]
    const installs = await withUnits(true, () => racingInstalls(scratch("units-"), checkouts))
    expect(installs).toBe("x\n")
  })
})
