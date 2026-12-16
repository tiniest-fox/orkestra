// A checkout's units through the engine: the first preparation queues the warm ones beside
// setup and the log records how each ended, every turn is handed the shim directory, every
// check `BASH_ENV`, and a trak whose checkout is in a sandbox holds the engine's port open
// there for its checks, as a turn holds it for itself — so a shim in the sandbox can ask.
//
// The units run on the real adapter over real shells; the agent and the checks are
// scripted. The sandbox is the engine's own answer that the trak's turns reach it from one
// (`TurnTools.reached`), counted where the port is opened.

import { join } from "node:path"
import { Effect, Layer, Ref } from "effect"
import { describe, expect, it } from "vitest"
import { McpServer } from "../../src/agent/types/session.js"
import type { Check } from "../../src/library/types/check.js"
import type { Library } from "../../src/library/types/library.js"
import { MemoryTurnToolsLayer } from "../../src/workflow/adapters/turn-tools-memory.js"
import { composer, composerRuns, runFlowWithAgentLog, step, stepRuns } from "../support/flow.js"
import { worktreeOf } from "../support/git.js"
import { workDeclaring } from "../support/library.js"
import { act, create, human, logged, logTags } from "../support/scenario.js"
import { reply } from "../support/scripted-agent.js"
import { type ChecksLog, pass } from "../support/scripted-checks.js"
import { inheritedEnvironment } from "../support/scripted-environment.js"
import { mount } from "../support/http.js"
import { job, scratch, statusOf, unitsOverShells } from "../support/units.js"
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

/** The fixture fleet with `work` declaring `verify`, and the project declaring `jobs`. */
const declaring = (jobs: Library["jobs"]): Library =>
  workDeclaring(["verify"], { checks: new Map([["verify", verify]]), jobs })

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
