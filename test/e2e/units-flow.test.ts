// A checkout's units through the engine: the first preparation queues the warm ones beside
// setup and the log records how each ended, every turn is handed the shim directory, every
// check `BASH_ENV`, and a trak whose checkout is in a sandbox holds the engine's port open
// there for its checks, as a turn holds it for itself — so a shim in the sandbox can ask.
// A unit that `needs: [setup]` waits for the setup script, is failed by its failure, and
// runs once a retry of setup passes.
//
// The units run on the real adapter over real shells; the agent and the checks are
// scripted. The sandbox is the engine's own answer that the trak's turns reach it from one
// (`TurnTools.reached`), counted where the port is opened.

import { join } from "node:path"
import { Deferred, Effect, Fiber, Layer, Ref } from "effect"
import { describe, expect, it } from "vitest"
import { McpServer } from "../../src/agent/types/session.js"
import type { Check } from "../../src/library/types/check.js"
import type { Library } from "../../src/library/types/library.js"
import { MemoryTurnToolsLayer } from "../../src/workflow/adapters/turn-tools-memory.js"
import { composer, composerRuns, runFlowWithAgentLog, step, stepRuns } from "../support/flow.js"
import { worktreeOf } from "../support/git.js"
import { workDeclaring } from "../support/library.js"
import { act, create, human, logged, logTags } from "../support/scenario.js"
import { Events } from "../../src/workflow/domain/event.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import type { TrakId } from "../../src/workflow/domain/trak.js"
import { Store } from "../../src/workflow/ports/store.js"
import { advance } from "../../src/workflow/runtime.js"
import { reply } from "../support/scripted-agent.js"
import { type ChecksLog, fail, heldBack, pass } from "../support/scripted-checks.js"
import { inheritedEnvironment } from "../support/scripted-environment.js"
import { mount } from "../support/http.js"
import { bash, job, scratch, shimmed, statusOf, unitsOverShells, until } from "../support/units.js"
import { unitRoutes } from "../../src/app/routes/units.js"

const verify: Check = {
  name: "verify",
  description: "Verifies.",
  timeoutSeconds: 60,
  askedEverySeconds: undefined,
  exclusive: false,
  cache: false,
  ignoresLinguistGenerated: false,
  units: undefined,
  cacheAcross: "platform",
  path: "/nowhere/verify.sh",
}

const setup: Check = { ...verify, name: "setup", path: "/nowhere/setup.sh" }

/**
 * The fixture fleet with `work` declaring `verify`, and the project declaring `jobs` —
 * and the setup script, where `withSetup`.
 */
const declaring = (jobs: Library["jobs"], withSetup = false): Library =>
  workDeclaring(["verify"], {
    checks: new Map([["verify", verify]]),
    jobs,
    ...(withSetup ? { setup } : {}),
  })

/**
 * The environment every flow gets, the units on real shells with nobody listening, and —
 * where `opened` is given — turns that reach the engine from a sandbox, each opening of
 * the engine's port there counted, and — where `listening` — an engine that hears a shim,
 * so a lazy unit waits to be asked for.
 */
const withUnits = (opened?: Ref.Ref<number>, listening = false) =>
  Layer.mergeAll(
    inheritedEnvironment,
    unitsOverShells({
      toolsRoot: join(scratch("tools-"), "tools"),
      ...(listening ? { engine: () => ({ url: "http://127.0.0.1:1", token: "tok" }) } : {}),
    }),
    opened === undefined
      ? Layer.empty
      : MemoryTurnToolsLayer(undefined, () =>
          Effect.succeed({
            tools: McpServer.Http({ url: "http://127.0.0.1:1/api/traks/t/mcp", headers: {} }),
            connection: () => McpServer.Http({ url: "http://127.0.0.1:1", headers: {} }),
            reach: () => Ref.update(opened, (n) => n + 1),
          }),
        ),
  )

const { call } = mount(unitRoutes)

/** A shim's request for `unit` at trak `id`, answered with its status code. */
const asked = (id: string, unit: string) =>
  Effect.map(
    call(new Request(`http://localhost/api/traks/${id}/units/${unit}`, { method: "POST" })),
    (response) => response.status,
  )

/** Whether a log's tags hold `tag`. */
const has =
  (tag: string) =>
  (tags: readonly string[]): boolean =>
    tags.includes(tag)

/** The unit events among a log's tags. */
const unitTags = (tags: readonly string[]) => tags.filter((t) => t.startsWith("Unit"))

/** What the engine laid over the environment of the check `name`'s first run. */
const envOf = (log: ChecksLog, name: string) => log.calls.find((c) => c.name === name)?.env

/** A composer turn and one step, approved through to its checks; the port's openings counted. */
const throughChecks = (lib: Library) =>
  Effect.gen(function* () {
    const opened = yield* Ref.make(0)
    yield* Effect.promise(() =>
      runFlowWithAgentLog(
        [composer("work"), step(1, "work", reply.artifact("done"))],
        (id) =>
          Effect.gen(function* () {
            yield* create(id, "Add a --json flag")
            yield* act(id, 0, human.approve())
            yield* logged(id, has("ChecksPassed"))
          }),
        lib,
        { verify: [pass] },
        undefined,
        undefined,
        withUnits(opened),
      ),
    )
    return yield* Ref.get(opened)
  })

/** The trak's checkout, once `WorktreeReady` is on its log. */
const checkoutOf = (id: TrakId) =>
  Effect.gen(function* () {
    yield* logged(id, has("WorktreeReady"))
    return replayHistory(id, yield* (yield* Store).events(id)).worktree?.path ?? ""
  })

/** The units the log says passed, in order. */
const passedOnLog = (id: TrakId) =>
  Effect.map(
    Effect.flatMap(Store, (store) => store.events(id)),
    (events) => events.flatMap((e) => (e._tag === "UnitPassed" ? [e.unit] : [])),
  )

/** `bundle` needs nothing and `env-file` needs setup, both warm; `env-file` is `fakeenv`. */
const besideSetup = (dir: string) =>
  declaring(
    new Map([
      job(dir, "bundle", { warm: true }),
      job(dir, "env-file", { warm: true, needs: ["setup"], triggers: ["fakeenv"] }),
    ]),
    true,
  )

describe("a checkout's units in the engine", () => {
  it("queues the warm ones as the checkout is made, logs how each ended, and hands every turn and check the shims, and a later turn what the job installed", async () => {
    const dir = scratch("units-")
    await runFlowWithAgentLog(
      [composer("work"), step(1, "work", reply.artifact("done"))],
      (id, agentLog, checksLog) =>
        Effect.gen(function* () {
          const worktree = worktreeOf(yield* create(id, "Add a --json flag"))
          yield* logged(id, has("UnitPassed"))
          yield* act(id, 0, human.approve())
          yield* logged(id, has("ChecksPassed"))
          const tags = yield* logTags(id)
          expect(unitTags(tags)).toEqual(["UnitStarted", "UnitPassed"])
          const shimDir = join(worktree.path, ".orkestra", ".shims")
          const pathFile = join(worktree.path, ".orkestra", ".units", "path.sh")
          expect(composerRuns(yield* agentLog)[0]?.shims?.first[0]).toBe(shimDir)
          // The step's turn starts after the job passed: what it named comes straight after.
          expect(stepRuns(yield* agentLog)[0]?.shims).toEqual({
            first: [shimDir, join(worktree.path, "vendor", "bin")],
            pathFile,
          })
          expect(envOf(yield* checksLog, "verify")).toMatchObject({ BASH_ENV: pathFile })
        }),
      declaring(
        new Map([
          job(dir, "gems", {
            warm: true,
            triggers: ["fakeruby"],
            body: 'echo vendor/bin >> "$ORKESTRA_PATH"',
          }),
        ]),
      ),
      { verify: [pass] },
      undefined,
      undefined,
      withUnits(),
    )
  })

  it("holds the engine's port open in the trak's sandbox for its checks, as for its turns", async () => {
    const dir = scratch("units-")
    const without = await Effect.runPromise(throughChecks(declaring(new Map())))
    const withJobs = await Effect.runPromise(
      throughChecks(declaring(new Map([job(dir, "gems", { triggers: ["fakeruby"] })]))),
    )
    // Once per turn either way; once more for the checks, where a shim there could ask.
    expect(withJobs - without).toBe(1)
  })

  it("answers a shim's request 202 once the unit is queued, and 404 for one nobody declares", async () => {
    const dir = scratch("units-")
    await runFlowWithAgentLog(
      [composer("work")],
      (id) =>
        Effect.gen(function* () {
          const worktree = worktreeOf(yield* create(id, "Add a --json flag"))
          expect(statusOf(worktree.path, "db")).toBe("lazy")
          expect(yield* asked(id, "db")).toBe(202)
          expect(statusOf(worktree.path, "db")).not.toBe("lazy")
          expect(yield* asked(id, "nobody")).toBe(404)
          yield* logged(id, has("UnitPassed"))
        }),
      declaring(new Map([job(dir, "db", { triggers: ["fakepsql"] })])),
      {},
      undefined,
      undefined,
      withUnits(undefined, true),
    )
  })
})

/** Whether the log holds `UnitPassed` twice. */
const twoPassed = (tags: readonly string[]): boolean =>
  tags.filter((t) => t === "UnitPassed").length === 2

/** Setup held until `release`: `bundle` runs beside it, and `env-file` only after it. */
const waitsBesideSetup = (release: Deferred.Deferred<void>) => (id: TrakId) =>
  Effect.gen(function* () {
    const created = yield* Effect.fork(create(id, "Add a --json flag"))
    const checkout = yield* checkoutOf(id)
    yield* until(() => statusOf(checkout, "bundle") === "passed")
    expect(statusOf(checkout, "env-file")).toBe("queued")
    // The status file is written before the log records `UnitPassed`: wait for the log.
    yield* logged(id, has("UnitPassed"))
    expect(yield* passedOnLog(id)).toEqual(["bundle"])
    yield* Deferred.succeed(release, undefined)
    yield* Fiber.join(created)
    yield* logged(id, twoPassed)
    const tags = yield* logTags(id)
    expect(tags.indexOf("SetupPassed")).toBeLessThan(tags.lastIndexOf("UnitStarted"))
    return yield* passedOnLog(id)
  })

/** Setup fails, a shim of `env-file` is called, then the trak is retried and setup passes. */
const failedThenRetried = (id: TrakId) =>
  Effect.gen(function* () {
    const failed = yield* create(id, "Add a --json flag")
    expect(failed.state._tag).toBe("Failed")
    const checkout = yield* checkoutOf(id)
    yield* until(() => statusOf(checkout, "env-file") === "failed")
    const ran = yield* bash(checkout, "fakeenv", shimmed(checkout))
    expect(ran.code).toBe(1)
    expect(ran.stderr).toContain(
      "env-file failed, so fakeenv did not run:\nenv-file waits for setup.sh, which failed:\nno lockfile",
    )
    // The status file is written before the log records `UnitPassed`: wait for the log.
    yield* logged(id, has("UnitPassed"))
    expect(yield* passedOnLog(id)).toEqual(["bundle"])
    // No trigger is called after this: the retry's pass alone runs `env-file`.
    yield* advance(id, Events.restarted(undefined))
    yield* logged(id, twoPassed)
    expect(statusOf(checkout, "env-file")).toBe("passed")
    return yield* passedOnLog(id)
  })

describe("a unit that needs setup, in the engine", () => {
  it("starts once setup passes, while a warm unit without the need starts beside it", async () => {
    const release = Effect.runSync(Deferred.make<void>())
    let passed: readonly string[] = []
    await runFlowWithAgentLog(
      [composer("work")],
      (id) => Effect.map(waitsBesideSetup(release)(id), (p) => void (passed = p)),
      besideSetup(scratch("units-")),
      { setup: [heldBack(Deferred.await(release), pass)] },
      undefined,
      undefined,
      withUnits(undefined, true),
    )
    expect(passed).toEqual(["bundle", "env-file"])
  })

  it("never runs where setup fails, says why in its shim, and runs once a retry of setup passes", async () => {
    let passed: readonly string[] = []
    await runFlowWithAgentLog(
      [composer("work")],
      (id) => Effect.map(failedThenRetried(id), (p) => void (passed = p)),
      besideSetup(scratch("units-")),
      { setup: [fail("no lockfile"), pass] },
      undefined,
      undefined,
      withUnits(undefined, true),
    )
    expect(passed).toEqual(["bundle", "env-file"])
  })
})
