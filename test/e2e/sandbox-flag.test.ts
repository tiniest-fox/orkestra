// What the setup and teardown scripts are told of where they run: `ORKESTRA_SANDBOX`, `0`
// for a trak on this machine and `1` for one whose checkout a runner's sandbox holds — on
// every route that runs setup, and on the teardown that undoes it.
//
// The checks are scripted, so this reads what the engine handed each run; that a script
// sees what it is handed, and that `env.sh` is told the same, is `checks-shell.test.ts`.
// The sandbox is a fake that holds every trak and places no checkout, so every spawn and
// file stays on this machine: the value comes from what the engine knows, not the machine.

import * as fs from "node:fs"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { Check } from "../../src/library/types/check.js"
import type { Runner } from "../../src/library/types/runner.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { Events } from "../../src/workflow/domain/event.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { advance, remakeSandbox, runTeardown } from "../../src/workflow/runtime.js"
import { composer, runFlowWithAgentLog, step } from "../support/flow.js"
import { worktreeOf } from "../support/git.js"
import { act, create, expectAwaiting, human, logged } from "../support/scenario.js"
import { library, runners } from "../support/library.js"
import { type ChecksLog, fail, pass } from "../support/scripted-checks.js"
import { reply } from "../support/scripted-agent.js"

const script = (name: string): Check => ({
  name,
  description: name,
  timeoutSeconds: 60,
  askedEverySeconds: undefined,
  exclusive: false,
  cache: true,
  ignoresLinguistGenerated: false,
  units: undefined,
  cacheAcross: "platform" as const,
  path: `/nowhere/${name}.sh`,
})

const scripts = library({ setup: script("setup"), teardown: script("teardown") })

const runner: Runner = {
  description: "Runs each trak in a sandbox of the fixture's.",
  secret: undefined,
  pass: [],
  idleMinutes: undefined,
  settings: {},
  path: "/nowhere/runner.sh",
}

const unused = Effect.die("not reached by these runs")

/** A runner's sandboxes that hold every trak and place no checkout off this machine. */
const holdingEvery: SandboxesShape = {
  inUse: Effect.succeed(true),
  holds: () => Effect.succeed(true),
  placeOf: () => Effect.succeed(undefined),
  project: Effect.succeed(undefined),
  create: () => unused,
  status: () => unused,
  idOf: () => Effect.succeed("sbx-1"),
  list: unused,
  release: () => unused,
  kill: () => unused,
  expose: () => unused,
  reach: () => unused,
  healthThrough: () => unused,
  transfer: () => unused,
  retried: () => unused,
  place: () => unused,
  write: () => unused,
  collect: () => unused,
  moveOut: () => unused,
  readInside: () => unused,
  stats: () => unused,
  copyHomeBack: () => Effect.void,
  copyHomeIn: () => Effect.succeed(true),
  awake: () => Effect.succeed(0),
  lost: () => Effect.void,
  resuming: () => Effect.succeed(false),
  remakeWith: () => Effect.void,
  stopIdleUnder: () => Effect.void,
  waitingBy: () => Effect.void,
  rebuild: () => unused,
  rebuildOf: () => Effect.succeed(undefined),
  leftBehindTo: () => Effect.void,
  asWork: (work) => work,
  shell: () => unused,
}

/** Whether a log's tags say setup passed — what `logged` waits on. */
const passed = (tags: readonly string[]): boolean => tags.includes("SetupPassed")

/** What each run of `name` was told, in order. */
const told = (log: ChecksLog, name: string): readonly (string | undefined)[] =>
  log.calls.filter((call) => call.name === name).map((call) => call.env?.["ORKESTRA_SANDBOX"])

/** `body` with the trak under a runner whose sandbox holds it, or on this machine. */
const placed =
  (underRunner: boolean) =>
  <A, E, R>(body: Effect.Effect<A, E, R>) =>
    underRunner
      ? body.pipe(
          Effect.provideService(Sandboxes, holdingEvery),
          Effect.provide(runners({ runner })),
        )
      : body

describe.each([
  { where: "on the engine's machine", underRunner: false, flag: "0" },
  { where: "in a runner's sandbox", underRunner: true, flag: "1" },
])("the setup and teardown scripts of a trak $where", ({ underRunner, flag }) => {
  const at = placed(underRunner)

  it(`are told ${flag} on the first run, its retry and the teardown`, async () => {
    await runFlowWithAgentLog(
      [composer("work")],
      (id, _agentLog, checksLog) =>
        at(
          Effect.gen(function* () {
            // Nothing holds the scripted CLI's commands, so the composer waits on setup, and
            // its failure fails the trak.
            const failed = yield* create(id, "Add a --json flag")
            expect(failed.state).toMatchObject({ _tag: "Failed", kind: "worktree" })
            yield* advance(id, Events.restarted(undefined))
            yield* logged(id, passed)
            const worktree = worktreeOf(failed)
            expect(yield* Effect.orDie(runTeardown(id, worktree))).toEqual({})
            const log = yield* checksLog
            expect(told(log, "setup")).toEqual([flag, flag])
            expect(told(log, "teardown")).toEqual([flag])
          }),
        ),
      scripts,
      { setup: [fail("no lockfile"), pass], teardown: [pass] },
    )
  })

  it(`is told ${flag} in a checkout made again`, async () => {
    await runFlowWithAgentLog(
      [composer("work"), step(1, "work", reply.artifact("done"))],
      (id, _agentLog, checksLog) =>
        at(
          Effect.gen(function* () {
            const worktree = worktreeOf(yield* create(id, "Add a --json flag"))
            fs.rmSync(worktree.path, { recursive: true, force: true })
            expectAwaiting(yield* act(id, 0, human.approve()), "approval")
            expect(told(yield* checksLog, "setup")).toEqual([flag, flag])
          }),
        ),
      scripts,
      { setup: [pass, pass] },
    )
  })
})

describe("a sandbox made again for a lost one", () => {
  it("runs setup told 1", async () => {
    await runFlowWithAgentLog(
      [],
      (_id, _agentLog, checksLog) =>
        placed(true)(
          Effect.gen(function* () {
            yield* Effect.orDie(remakeSandbox(TrakId.make("lost-trak")))
            expect(told(yield* checksLog, "setup")).toEqual(["1"])
          }),
        ),
      scripts,
      { setup: [pass] },
    )
  })
})
