// `GET /api/rest`: what holds this engine awake, whether it waits on GitHub, and when a
// timed wait is next due.
//
// Each case puts the engine in one state and reads the whole report, so a kind that leaked
// into a state it does not belong to fails there too. Nothing here forks the sweeps but the
// case about the boot: every other one counts the first passes itself, since what it asks is
// what the report says once they have finished.
//
// `rest.test.ts` is about a trak coming to rest, which is another thing.

import * as HttpApp from "@effect/platform/HttpApp"
import type { HttpServerRequest } from "@effect/platform/HttpServerRequest"
import { toWeb } from "@effect/platform/HttpServerResponse"
import { Deferred, Effect, Fiber, Layer, Schedule, Schema, Scope, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { RestDto } from "@orkestra/shared/dto/host-engine"
import { SessionId } from "../../src/agent/types/session.js"
import { USER_HEADER } from "../../src/app/access.js"
import { type BootActor, BootPasses } from "../../src/app/boot-passes.js"
import {
  ComposerDrives,
  composerDrivesLayer,
  holdComposerMessage,
} from "../../src/app/composer-drives.js"
import { Conditions, startConditionSweep } from "../../src/app/conditions.js"
import { Drives } from "../../src/app/drive.js"
import { EngineActions } from "../../src/app/engine-actions.js"
import { forgePass, forgeSweep, startForgeSweep, sweepMemory } from "../../src/app/forge-sweep.js"
import { GoalDrives } from "../../src/app/goal-drives.js"
import { reconcileGoals, startGoalWatching } from "../../src/app/goals.js"
import { HostGitLayer } from "../../src/app/host-git.js"
import { forwardToPush, Push, type PushPayload } from "../../src/app/push.js"
import { restRoutes } from "../../src/app/routes/rest.js"
import type { Check } from "../../src/library/types/check.js"
import type { HostedProcess } from "../../src/library/types/process.js"
import { Lib } from "../../src/library/ports/library.js"
import {
  BranchName,
  CommitSha,
  ForgeAnswer,
  ForgeListing,
  ForgeMerge,
  WorktreePath,
} from "../../src/vcs/index.js"
import { Forge, type ForgeShape } from "../../src/vcs/ports/forge.js"
import { Vcs, type VcsShape } from "../../src/vcs/ports/vcs.js"
import type { PullRequestSummary } from "../../src/vcs/types/pull-request.js"
import { ShellHostedProcessesLayer } from "../../src/workflow/adapters/processes-shell.js"
import { IDLE_AFTER_MS } from "../../src/workflow/domain/activity.js"
import { type Event, Events } from "../../src/workflow/domain/event.js"
import { GoalEvents, type GoalSpec } from "../../src/workflow/domain/goal.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { GoalId, TrakId } from "../../src/workflow/domain/trak.js"
import { Feed, Frame, type Framed } from "../../src/workflow/ports/feed.js"
import { GoalStore } from "../../src/workflow/ports/goal-store.js"
import { HostedProcesses } from "../../src/workflow/ports/hosted-processes.js"
import { Runs } from "../../src/workflow/ports/runs.js"
import { Seeds } from "../../src/workflow/ports/seeds.js"
import { Setups } from "../../src/workflow/ports/setups.js"
import { Store, type StoreShape } from "../../src/workflow/ports/store.js"
import { StoreFailed, StoreUndecodable } from "../../src/workflow/ports/store-errors.js"
import { settableClock } from "../support/clock.js"
import { countingStore, noReads, timesRead } from "../support/counting-store.js"
import { fakeServers, processFrames } from "../support/fake-servers.js"
import {
  composer,
  composerHandingOff,
  composerHangs,
  runFlow,
  runFlowWithAgentLog,
  step,
  stepHangs,
} from "../support/flow.js"
import { forgeSaying, noneMerged, refusesOpen } from "../support/forge.js"
import { mount } from "../support/http.js"
import { library } from "../support/library.js"
import {
  act,
  create,
  createAndStart,
  expectAwaiting,
  human,
  idle,
  interrupted,
  logged,
  turnInFlight,
  workWaitingOn,
} from "../support/scenario.js"
import { hangsOn, onPrompt, reply } from "../support/scripted-agent.js"
import { fail } from "../support/scripted-checks.js"
import { inheritedEnvironment } from "../support/scripted-environment.js"
import { seedLog } from "../support/seed.js"

const { call, router } = mount(restRoutes)

const HOUR = 3_600_000
const SESSION = SessionId.make("00000000-0000-4000-8000-000000000009")

const asked = (headers: Record<string, string> = {}) =>
  call(new Request("http://localhost/api/rest", { headers }))

/** The report, its kinds in order of name: the wire promises each once and in no order. */
const report = Effect.gen(function* () {
  const response = yield* asked()
  const body: unknown = yield* Effect.promise(async (): Promise<unknown> =>
    JSON.parse(await toWeb(response).text()),
  )
  const read = Schema.decodeUnknownSync(RestDto)(body)
  return { ...read, awake: read.awake.toSorted() }
})

/** Every actor's first pass, counted as finished. */
const settled = Effect.gen(function* () {
  const passes = yield* BootPasses
  yield* passes.finished("conditions")
  yield* passes.finished("forge")
  yield* passes.finished("goals")
})

/** An engine nothing holds and nothing waits on GitHub for, after one forge pass. */
const AT_REST = { awake: [], github: { waits: false, passes: 1 } }
const heldBy = (...awake: readonly string[]) => ({ ...AT_REST, awake })
const ON_GITHUB = { awake: [], github: { waits: true, passes: 1 } }

const until = <R>(holds: Effect.Effect<boolean, never, R>) =>
  holds.pipe(
    Effect.repeat({ until: (yes) => yes, schedule: Schedule.spaced("1 millis") }),
    Effect.timeout("20 seconds"),
    Effect.orDie,
  )

/** Drive the trak on `event` in the background, as a press does. */
const startWith = (id: TrakId, event: Event) =>
  Effect.flatMap(Drives, (drives) => drives.start(id, () => event))

const isComposed = (e: Event): boolean => e._tag === "ComposerReturned"

const hasTag =
  (tag: Event["_tag"]) =>
  (tags: readonly string[]): boolean =>
    tags.includes(tag)

const conversing = (id: TrakId) => Effect.flatMap(ComposerDrives, (drives) => drives.running(id))

const hasPassed = (actor: BootActor) =>
  Effect.flatMap(BootPasses, (passes) => Effect.map(passes.counts, (all) => all[actor] > 0))

const spawnedBy = (servers: { readonly spawned: readonly string[] }) =>
  Effect.sync(() => servers.spawned.length > 0)

const WORK = [composer("work"), step(1, "work", reply.artifact("done"))]

/** A trak cut and being planned, with nothing driving it. */
const composing = (id: TrakId) =>
  Effect.flatMap(Store, (store) =>
    seedLog(store, id, [
      Events.trakCreated("d"),
      Events.worktreeReady({
        path: WorktreePath.make("/tmp/wt"),
        branch: BranchName.make("trak/t"),
        base: CommitSha.make("base000"),
      }),
    ]),
  )

describe("a trak that something runs for", () => {
  it("holds the engine while its turn runs, and not once it stands at a gate", async () => {
    await runFlow([composer("work"), stepHangs(1, "work")], (id) =>
      Effect.gen(function* () {
        yield* settled
        yield* create(id, "Add a --json flag")
        // A gate waits on a person, and that holds nothing.
        expect(yield* report).toStrictEqual(AT_REST)

        yield* startWith(id, Events.humanActed(0, human.approve()))
        yield* turnInFlight(id)
        expect(yield* report).toStrictEqual(heldBy("trak"))
      }),
    )
  })

  it("holds the engine through a setup or a seed that outlives the drive", async () => {
    await runFlow([], (id) =>
      Effect.gen(function* () {
        yield* settled
        yield* composing(id)
        const setups = yield* Setups
        yield* setups.start(id, Effect.never)
        expect(yield* report).toStrictEqual(heldBy("trak"))
        yield* setups.stop(id)
        expect(yield* report).toStrictEqual(AT_REST)

        yield* (yield* Seeds).start(id, Effect.never, false)
        expect(yield* report).toStrictEqual(heldBy("trak"))
      }),
    )
  })

  it("holds the engine for a detached turn waiting to be rejoined, and not for one cut off", async () => {
    await runFlow([], (id) =>
      Effect.gen(function* () {
        yield* settled
        yield* composing(id)
        yield* interrupted(id, { step: undefined, sessionId: SESSION })
        // Nothing runs it, and nothing will before a person's Resume.
        expect(yield* report).toStrictEqual(AT_REST)

        yield* Scope.extend(
          (yield* Runs).turn(id, {
            step: undefined,
            sessionId: SESSION,
            agentPid: undefined,
            agentStart: undefined,
            usage: undefined,
            estimate: undefined,
            rejoin: "exec-1",
          }),
          yield* Scope.make(),
        )
        expect(yield* report).toStrictEqual(heldBy("trak"))
      }),
    )
  })
})

describe("a composer turn beside a trak", () => {
  it("holds the engine beside the step it runs along", async () => {
    await runFlow(
      [composer("work"), stepHangs(1, "work"), hangsOn(/## What the person said/)],
      (id) =>
        Effect.gen(function* () {
          yield* settled
          yield* startWith(id, Events.trakCreated("Add a flag", undefined, "auto"))
          yield* logged(id, hasTag("ConditionsMet"))
          yield* turnInFlight(id)
          yield* holdComposerMessage(id, "And the config file?", undefined, ".").pipe(Effect.orDie)
          yield* until(conversing(id))
          expect(yield* report).toStrictEqual(heldBy("composer", "trak"))
        }),
    )
  })
})

/** The composer's turns over the flow's store, its log's read and its append each run after a gate. */
const composersRunning = (reading: Effect.Effect<void>, appending: Effect.Effect<void>) =>
  composerDrivesLayer.pipe(
    Layer.provide(
      Layer.effect(
        Store,
        Effect.map(Store, (store): StoreShape => ({
          ...store,
          list: () => Effect.succeed([]),
          events: (id) => Effect.zipRight(reading, store.events(id)),
          append: (id, events, options) =>
            Effect.zipRight(appending, store.append(id, events, options)),
        })),
      ),
    ),
  )

describe("a composer turn a trak came to rest beside", () => {
  it("holds the engine as it starts, and until what it said is on the log", async () => {
    const reading = gate()
    const appending = gate()
    await runFlow([...WORK, onPrompt(/## What the person said/, "It reads the file.")], (id) =>
      Effect.gen(function* () {
        yield* settled
        yield* finishing(id, Events.trakCreated("Add a flag"))
        yield* seedLog(yield* Store, id, [Events.composerAsked("m1", "And the config file?")])
        // No boot starts this turn, so its message alone holds nothing.
        expect(yield* report).toStrictEqual(AT_REST)

        yield* (yield* ComposerDrives).kick(id)
        yield* reading.reached
        expect(yield* report).toStrictEqual(heldBy("action"))
        yield* reading.open
        yield* appending.reached
        expect(yield* conversing(id)).toBe(false)
        // Asked of the count itself: a report waits for the log permit this append holds.
        expect(yield* (yield* EngineActions).going).toBe(true)
        yield* appending.open
        yield* until(atRestNow)
        const log = yield* (yield* Store).events(id)
        expect(log.at(-1)?._tag).toBe("ComposerConversed")
      }).pipe(Effect.provide(composersRunning(reading.hold, appending.hold))),
    )
  })
})

const GOAL = GoalId.make("ship")
const SPEC: GoalSpec = { file: "ship", title: "Ship", line: "l", finished: "done", limits: {} }

/** The goal with its first turn over and `opened` under it. */
const watching = (...opened: readonly TrakId[]) =>
  Effect.flatMap(GoalStore, (store) =>
    seedLog(store, GOAL, [
      GoalEvents.started(SPEC),
      ...opened.map((t, i) => GoalEvents.trakOpened(`c${String(i)}`, t, t, "smart")),
      GoalEvents.turnEnded(SESSION, 0, undefined),
    ]),
  )

const goalRunning = Effect.flatMap(GoalDrives, (drives) => drives.running(GOAL))

const goalWoken = Effect.gen(function* () {
  const log = yield* (yield* GoalStore).events(GOAL).pipe(Effect.orDie)
  return log.filter((e) => e._tag === "GoalTurnEnded").length === 2 && !(yield* goalRunning)
})

/** The composer, finishing at once with a goal to start. */
const PROPOSES_GOAL = onPrompt(
  /Compose a pipeline/,
  reply.finishedProposingGoal("Nothing to build here.", "Rebuild the importer."),
)

describe("a goal", () => {
  it("holds the engine while a turn is owed, and while it runs", async () => {
    await runFlow([hangsOn(/Open the traks you are confident in/)], () =>
      Effect.gen(function* () {
        yield* settled
        yield* seedLog(yield* GoalStore, GOAL, [GoalEvents.started(SPEC)])
        expect(yield* report).toStrictEqual(heldBy("goal-owed"))

        yield* (yield* GoalDrives).kick(GOAL)
        yield* until(goalRunning)
        expect((yield* report).awake).toContain("goal")
      }),
    )
  })

  it("holds the engine until what its trak came to is filed and read", async () => {
    await runFlow([onPrompt(/traks needs you/, "Read them.")], (id) =>
      Effect.gen(function* () {
        yield* settled
        yield* seedLog(yield* Store, id, [
          Events.trakForGoal("work", "smart", GOAL),
          Events.worktreeFailed("setup failed"),
        ])
        yield* watching(id)
        expect(yield* report).toStrictEqual(heldBy("goal-owed"))

        yield* reconcileGoals
        yield* until(goalWoken)
        // The trak has failed, which is a person's to answer.
        expect(yield* report).toStrictEqual(AT_REST)
      }),
    )
  })

  it("holds the engine for a hand-off its log does not have", async () => {
    await runFlow(
      [composerHandingOff(["Fix the deploy hook."], "work"), stepHangs(1, "work")],
      (id) =>
        Effect.gen(function* () {
          yield* settled
          yield* watching(id)
          yield* startWith(id, Events.trakForGoal("Check the deploy", "auto", GOAL))
          yield* logged(id, hasTag("HandedOff"))
          yield* turnInFlight(id)
          expect(yield* report).toStrictEqual(heldBy("goal-owed", "trak"))
        }),
    )
  })

  it("holds the engine until it hears that its sub-goal ended", async () => {
    await runFlow([], () =>
      Effect.gen(function* () {
        yield* settled
        const goals = yield* GoalStore
        const sub = GoalId.make("accounts")
        yield* seedLog(goals, sub, [
          GoalEvents.started({ ...SPEC, file: "accounts" }, undefined, {
            parent: GOAL,
            call: "s1",
          }),
          GoalEvents.turnEnded(SESSION, 0, undefined),
        ])
        yield* watching()
        yield* seedLog(goals, GOAL, [GoalEvents.subgoalOpened("s1", sub, "Accounts")])
        expect(yield* report).toStrictEqual(AT_REST)

        yield* seedLog(goals, sub, [GoalEvents.dropped("not wanted")])
        expect(yield* report).toStrictEqual(heldBy("goal-owed"))
      }),
    )
  })

  it("holds the engine while one a trak proposed has not started, its idle trak's log shut", async () => {
    const reads = noReads()
    await runFlow(
      [PROPOSES_GOAL],
      (id) =>
        Effect.gen(function* () {
          yield* settled
          yield* create(id, "Think the importer through", "auto")
          expect(yield* report).toStrictEqual(heldBy("goal-owed"))

          const later = settableClock(Date.now() + 2 * IDLE_AFTER_MS)
          const reportLater = report.pipe(Effect.withClock(later.clock))
          yield* reportLater
          const opened = timesRead(reads.events, id)
          expect(yield* reportLater).toStrictEqual(heldBy("goal-owed"))
          expect(timesRead(reads.events, id)).toBe(opened)
        }),
      undefined,
      countingStore(reads),
    )
  })
})

const WEB: HostedProcess = {
  name: "web",
  description: "the project's web server",
  page: true,
  readySeconds: 5,
  needs: [],
  triggers: [],
  warm: false,
  priority: false,
  path: "/project/.orkestra/processes/web.sh",
}

describe("a hosted process", () => {
  it.each([
    ["a trak's checkout", TrakId.make("scenario-trak")],
    ["the project's checkout", undefined],
  ])("holds the engine while it is up in %s, coming up included", async (_where, at) => {
    const servers = fakeServers({ web: "when-told" })
    const hosting = ShellHostedProcessesLayer({ record: undefined }).pipe(
      Layer.provide(
        Layer.mergeAll(
          servers.layer,
          inheritedEnvironment,
          processFrames().layer,
          Layer.succeed(Lib, library({ processes: new Map([["web", WEB]]) })),
        ),
      ),
    )
    await runFlow([], () =>
      Effect.gen(function* () {
        yield* settled
        const processes = yield* HostedProcesses
        expect(yield* report).toStrictEqual(AT_REST)

        const starting = yield* Effect.fork(processes.start(at, "/project", "web"))
        yield* until(spawnedBy(servers))
        expect(yield* report).toStrictEqual(heldBy("process"))
        yield* servers.up("web")
        yield* Effect.orDie(Fiber.join(starting))
        expect(yield* report).toStrictEqual(heldBy("process"))

        yield* Effect.orDie(processes.stop(at, "web"))
        expect(yield* report).toStrictEqual(AT_REST)
      }).pipe(Effect.provide(hosting)),
    )
  })
})

const ASKED_EVERY = 60
const SCRIPTS = new Map([
  [
    "pr-merged",
    {
      name: "pr-merged",
      description: "Whether this branch's pull request has merged.",
      timeoutSeconds: 30,
      askedEverySeconds: ASKED_EVERY,
      exclusive: false,
      cache: true,
      ignoresLinguistGenerated: false,
      units: undefined,
      cacheAcross: "platform" as const,
      path: "/repo/.orkestra/checks/pr-merged.sh",
    },
  ],
])

/** The project's `deploy.sh`, without which nothing may wait on `deployed`. */
const DEPLOY: Check = {
  name: "deploy",
  description: "Whether the merge commit is live.",
  timeoutSeconds: 30,
  askedEverySeconds: ASKED_EVERY,
  exclusive: false,
  cache: true,
  ignoresLinguistGenerated: false,
  units: undefined,
  cacheAcross: "platform",
  path: "/repo/.orkestra/deploy.sh",
}

const PLANNED = [
  composer("plan", "work"),
  step(1, "plan", reply.artifact("the plan")),
  step(2, "work", reply.artifact("posted the update")),
]

/** Approve the plan and the first step, which leaves the trak resting on the second's wait. */
const untilWaiting = (id: TrakId) =>
  Effect.gen(function* () {
    expectAwaiting(yield* createAndStart(id, "Add a --json flag"), "approval")
    yield* act(id, 1, human.approve())
  })

const gaveUp = (tags: readonly string[]): boolean =>
  tags.filter((tag) => tag === "ConditionsUnmet").length === 2

describe("a trak resting on a condition", () => {
  it("holds the engine while the project's script is still asked, and not once it gave up", async () => {
    await runFlowWithAgentLog(
      PLANNED,
      (id, _agent, checks) =>
        Effect.gen(function* () {
          yield* settled
          yield* untilWaiting(id)
          expect(yield* report).toStrictEqual(heldBy("condition"))
          // The report asked the script nothing: its one run is the one that rested the trak.
          expect((yield* checks).ran).toEqual(["pr-merged"])

          const clock = settableClock(Date.now() + ASKED_EVERY * 1000)
          yield* (yield* Conditions).sweep.pipe(Effect.withClock(clock.clock))
          yield* logged(id, gaveUp)
          yield* idle(id)
          expect(yield* report).toStrictEqual(AT_REST)
        }),
      workWaitingOn(["pr-merged"], { checks: SCRIPTS }),
      { "pr-merged": [fail("still open", 1), fail("closed without merging", 2)] },
    )
  })

  it("reports the instant of a timed wait until it passes, and then holds the engine", async () => {
    await runFlow(
      [
        composer("plan", { agent: "work", instruction: "Produce the work.", wait_until: "PT8H" }),
        step(1, "plan", reply.artifact("the plan")),
      ],
      (id) =>
        Effect.gen(function* () {
          yield* settled
          yield* untilWaiting(id)
          const log = yield* (yield* Store).events(id)
          const composed = log.find(isComposed)?.at ?? 0
          const due = composed + 8 * HOUR
          expect(yield* report).toStrictEqual({ ...AT_REST, due })

          const at = settableClock(due - 1)
          const reportThen = report.pipe(Effect.withClock(at.clock))
          expect(yield* reportThen).toStrictEqual({ ...AT_REST, due })
          at.advance(1)
          expect(yield* reportThen).toStrictEqual(heldBy("time"))
        }),
    )
  })
})

/** A forge on which every branch's pull request is open. */
const OPEN = forgeSaying(
  ForgeAnswer.Found({
    pullRequest: {
      number: 7,
      title: "Work",
      url: "https://forge/pr/7",
      state: "open",
      isDraft: false,
      merging: "clean",
      rollup: "passed",
      checks: [],
      reviews: [],
      conversation: [],
      truncated: [],
      mergeMethods: [],
    },
  }),
)

/** Take the trak `born` starts to `Finished`, through both of its gates. */
const finishing = (id: TrakId, born: Event) =>
  Effect.gen(function* () {
    yield* startWith(id, born)
    yield* idle(id)
    yield* act(id, 0, human.approve())
    yield* act(id, 1, human.approve())
  })

describe("a wait on GitHub", () => {
  it.each(["merged", "deployed"] as const)(
    "is reported for a trak that waits on `%s`, and holds nothing",
    async (name) => {
      await runFlow(
        [
          composer("plan", { agent: "review", instruction: "Check it.", wait_for: name }),
          step(1, "plan", reply.artifact("the plan")),
        ],
        (id) =>
          Effect.gen(function* () {
            yield* settled
            yield* untilWaiting(id)
            expect(yield* report).toStrictEqual(ON_GITHUB)
          }),
        library({ deploy: DEPLOY }),
        undefined,
        OPEN,
      )
    },
  )

  it("is reported for a finished trak merging itself, and not for one that is not", async () => {
    await runFlow([...WORK, ...WORK], (id) =>
      Effect.gen(function* () {
        yield* settled
        yield* finishing(id, Events.trakCreated("Add a flag"))
        expect(yield* report).toStrictEqual(AT_REST)

        const merging = TrakId.make("merging-itself")
        yield* finishing(merging, Events.trakCreated("Add a flag", undefined, "manual", true))
        expect(yield* report).toStrictEqual(ON_GITHUB)
      }),
    )
  })

  it("is reported for a goal awaiting its own pull request", async () => {
    await runFlow([], () =>
      Effect.gen(function* () {
        yield* settled
        yield* seedLog(yield* GoalStore, GOAL, [
          GoalEvents.started({ ...SPEC, branch: "goal/ship" }),
          GoalEvents.doneProposed("c1", "All of it landed."),
          GoalEvents.turnEnded(SESSION, 0, undefined),
        ])
        // At its done gate, which is a person's.
        expect(yield* report).toStrictEqual(AT_REST)

        yield* seedLog(yield* GoalStore, GOAL, [
          GoalEvents.pullOpened("https://forge/pr/7", "main"),
        ])
        expect(yield* report).toStrictEqual(ON_GITHUB)
      }),
    )
  })
})

const FINISHING = TrakId.make("merging-itself")

/** A pull request GitHub would merge: open, clean, its checks passed on one head. */
const MERGEABLE = {
  number: 7,
  title: "Work",
  url: "https://forge/pr/7",
  state: "open",
  isDraft: false,
  merging: "clean",
  checks: "passed",
  head: "aaa111",
  base: "main",
} as const

/** An effect a test holds open: whether it was reached, and what lets it go on. */
const gate = () => {
  const reached = Effect.runSync(Deferred.make<void>())
  const open = Effect.runSync(Deferred.make<void>())
  return {
    hold: Effect.zipRight(Deferred.succeed(reached, undefined), Deferred.await(open)),
    reached: Deferred.await(reached).pipe(Effect.timeout("20 seconds"), Effect.orDie),
    open: Deferred.succeed(open, undefined),
  }
}

/** A forge listing `pull` for every branch, its listing and its merge each run after `before`. */
const forgeRunning = (
  pull: PullRequestSummary,
  before: { readonly listing?: Effect.Effect<void>; readonly merge?: Effect.Effect<void> },
) =>
  Layer.succeed(Forge, {
    listing: (branches) =>
      Effect.as(
        before.listing ?? Effect.void,
        ForgeListing.Listed({ entries: branches.map((branch) => ({ branch, pull })) }),
      ),
    merge: () => Effect.as(before.merge ?? Effect.void, ForgeMerge.Merged()),
    pullRequest: () => Effect.succeed(ForgeAnswer.None()),
    openPullRequest: refusesOpen,
    mergedHeads: noneMerged,
  } satisfies ForgeShape)

/** The flow's `Vcs` with `over` laid on it, and a `HostGit` of its own over that. */
const gitWith = (over: Partial<VcsShape>) =>
  HostGitLayer.pipe(
    Layer.provideMerge(
      Layer.effect(
        Vcs,
        Effect.map(Vcs, (vcs) => ({ ...vcs, ...over })),
      ),
    ),
  )

/** A goal with a branch whose pull request is open, waiting for it to merge. */
const AWAITING_MERGE = [
  GoalEvents.started({ ...SPEC, branch: "goal/ship" }),
  GoalEvents.doneProposed("c1", "All of it landed."),
  GoalEvents.turnEnded(SESSION, 0, undefined),
  GoalEvents.pullOpened("https://forge/pr/7", "main"),
]

const atRestNow = Effect.map(Effect.orDie(report), (now) => now.awake.length === 0)

describe("an engine action no drive carries", () => {
  it("holds the engine while a trak's pull request is merged, and not while GitHub is only asked", async () => {
    const listing = gate()
    const merging = gate()
    await runFlow(
      WORK,
      () =>
        Effect.gen(function* () {
          yield* settled
          yield* finishing(FINISHING, Events.trakCreated("Add a flag", undefined, "manual", true))
          const memory = yield* sweepMemory
          const first = yield* Effect.fork(forgeSweep(memory))
          yield* listing.reached
          expect(yield* report).toStrictEqual(ON_GITHUB)
          yield* listing.open
          yield* Fiber.join(first)

          const second = yield* Effect.fork(forgeSweep(memory))
          yield* merging.reached
          expect(yield* report).toStrictEqual({ ...ON_GITHUB, awake: ["action"] })
          yield* merging.open
          yield* Fiber.join(second)
          yield* until(atRestNow)
        }),
      undefined,
      undefined,
      forgeRunning(MERGEABLE, { listing: listing.hold, merge: merging.hold }),
    )
  })

  it("holds the engine for the update after a merge, past the end of the second forge pass", async () => {
    const fetching = gate()
    await runFlow(
      WORK,
      () =>
        Effect.gen(function* () {
          yield* settled
          yield* finishing(FINISHING, Events.trakCreated("Add a flag", undefined, "manual", true))
          const memory = yield* sweepMemory
          yield* forgeSweep(memory)
          yield* forgeSweep(memory)
          yield* (yield* BootPasses).finished("forge")
          // Read before anything waits for the fetch: the update is counted as the merge ends.
          const after = { waits: true, passes: 2 }
          expect(yield* report).toStrictEqual({ awake: ["action"], github: after })
          yield* fetching.reached
          expect(yield* report).toStrictEqual({ awake: ["action"], github: after })

          yield* fetching.open
          yield* until(atRestNow)
        }).pipe(Effect.provide(gitWith({ fetch: () => Effect.as(fetching.hold, undefined) }))),
      undefined,
      undefined,
      forgeRunning(MERGEABLE, {}),
    )
  })

  it("holds the engine while a goal ends on its merged pull request, its checkout's removal included", async () => {
    const removing = gate()
    const fetching = gate()
    const over: Partial<VcsShape> = {
      goalStanding: () =>
        Effect.succeed({ base: BranchName.make("main"), onOrigin: true, unlanded: [] }),
      removeGoalCheckout: () => removing.hold,
      fetch: () => Effect.as(fetching.hold, undefined),
    }
    await runFlow(
      [],
      () =>
        Effect.gen(function* () {
          yield* settled
          const goals = yield* GoalStore
          yield* seedLog(goals, GOAL, AWAITING_MERGE)
          const sweeping = yield* Effect.fork(Effect.flatMap(sweepMemory, forgeSweep))
          yield* removing.reached
          // The goal is at rest on its own log, and waits on GitHub for nothing more.
          expect((yield* goals.events(GOAL)).at(-1)?._tag).toBe("GoalPullMerged")
          expect(yield* report).toStrictEqual(heldBy("action"))

          yield* removing.open
          yield* Fiber.join(sweeping)
          expect(yield* report).toStrictEqual(heldBy("action"))
          yield* fetching.open
          yield* until(atRestNow)
          expect(yield* report).toStrictEqual(AT_REST)
        }).pipe(Effect.provide(gitWith(over))),
      undefined,
      undefined,
      forgeRunning({ ...MERGEABLE, state: "merged", mergeCommit: "9f31c07aa11" }, {}),
    )
  })
})

/** A forge that refuses every merge of the pull request it lists, which `say` changes. */
const refusingForge = () => {
  let pull: PullRequestSummary = MERGEABLE
  const layer = Layer.succeed(Forge, {
    listing: (branches) =>
      Effect.sync(() =>
        ForgeListing.Listed({ entries: branches.map((branch) => ({ branch, pull })) }),
      ),
    merge: () => Effect.succeed(ForgeMerge.Refused({ why: "Not mergeable" })),
    pullRequest: () => Effect.succeed(ForgeAnswer.None()),
    openPullRequest: refusesOpen,
    mergedHeads: noneMerged,
  } satisfies ForgeShape)
  const say = (next: PullRequestSummary) => Effect.sync(() => (pull = next))
  return { layer, say }
}

/** The sweep's memory once GitHub has refused the trak's first merge, on the second pass. */
const refusedOnce = Effect.gen(function* () {
  yield* settled
  yield* finishing(FINISHING, Events.trakCreated("Add a flag", undefined, "manual", true))
  const memory = yield* sweepMemory
  yield* forgeSweep(memory)
  const waiting = yield* Effect.fork(forgePass(memory, "1 hour"))
  yield* until(
    Effect.flatMap(BootPasses, (passes) => Effect.map(passes.counts, (all) => all.forge === 2)),
  )
  return { memory, waiting }
})

const RETRYING = { awake: ["action"], github: { waits: true, passes: 2 } }

describe("a merge GitHub refused", () => {
  it("holds the engine between passes, until the sweep has stopped and said why", async () => {
    await runFlow(
      WORK,
      () =>
        Effect.gen(function* () {
          const { memory, waiting } = yield* refusedOnce
          expect(yield* report).toStrictEqual(RETRYING)
          yield* Fiber.interrupt(waiting)

          yield* forgePass(memory, "1 millis")
          yield* idle(FINISHING)
          const log = yield* (yield* Store).events(FINISHING)
          expect(log.at(-1)?._tag).toBe("AutoMergeStopped")
          expect(yield* report).toStrictEqual({ awake: [], github: { waits: false, passes: 4 } })
        }),
      undefined,
      undefined,
      refusingForge().layer,
    )
  })

  it("holds nothing once the pull request is waiting again", async () => {
    const forge = refusingForge()
    await runFlow(
      WORK,
      () =>
        Effect.gen(function* () {
          const { memory, waiting } = yield* refusedOnce
          expect(yield* report).toStrictEqual(RETRYING)
          yield* Fiber.interrupt(waiting)

          yield* forge.say({ ...MERGEABLE, checks: "running" })
          yield* forgePass(memory, "1 hour")
          expect(yield* report).toStrictEqual({ awake: [], github: { waits: true, passes: 3 } })
        }),
      undefined,
      undefined,
      forge.layer,
    )
  })
})

/** `Push`, with `before` run ahead of each send, over the flow's own. */
const pushAfter = (before: Effect.Effect<void>) =>
  Layer.effect(
    Push,
    Effect.map(Push, (inner) => ({
      ...inner,
      sendTo: (payload: PushPayload, whose: (user: string | undefined) => boolean) =>
        Effect.zipRight(before, inner.sendTo(payload, whose)),
    })),
  )

/** The drain over every frame from now on, as the boot starts it. */
const draining = Effect.flatMap(Feed, (feed) =>
  Effect.flatMap(feed.since(0), (replay) => Effect.forkScoped(forwardToPush(replay.frames))),
)

/** `id`'s newest append as the feed carries it, under a frame id of the test's choosing. */
const frameOf = (id: TrakId, frameId: number) =>
  Effect.gen(function* () {
    const log = yield* (yield* Store).events(id)
    const framed: Framed = {
      id: frameId,
      frame: Frame.Appended({
        id,
        seq: log.length,
        event: log.at(-1) ?? Events.closed(),
        trak: replayHistory(id, log),
        was: replayHistory(id, log.slice(0, -1)).state,
      }),
    }
    return framed
  }).pipe(Effect.orDie)

/** A feed that shows `id` being planned, drops the frame of its failure, and jumps past it. */
const missedFailure = (id: TrakId) =>
  Effect.gen(function* () {
    yield* composing(id)
    const seen = yield* frameOf(id, 1)
    yield* seedLog(yield* Store, id, [Events.worktreeFailed("setup failed")])
    const jumped: Framed = { id: 5, frame: Frame.InFlight({ id, turn: undefined }) }
    return Stream.concat(Stream.make(seen, jumped), Stream.never)
  }).pipe(Effect.orDie, Stream.unwrap)

describe("a notification the engine sends by itself", () => {
  it.each([
    ["is answered", Effect.void],
    ["dies", Effect.die("the push service went")],
  ])("holds the engine once a trak is at its gate, until the send %s", async (_how, ending) => {
    const sending = gate()
    await runFlow([composer("work")], (id) =>
      Effect.gen(function* () {
        yield* settled
        yield* draining
        // A trak that needs nobody sends nothing, and holds nothing.
        yield* composing(TrakId.make("being-planned"))
        yield* until(atRestNow)

        yield* create(id, "Add a --json flag")
        yield* sending.reached
        yield* idle(id)
        expect(yield* report).toStrictEqual(heldBy("action"))
        yield* sending.open
        yield* until(atRestNow)
      }).pipe(Effect.scoped, Effect.provide(pushAfter(Effect.zipRight(sending.hold, ending)))),
    )
  })

  it("holds the engine for one found by re-reading the logs after missed frames", async () => {
    const sending = gate()
    await runFlow([], (id) =>
      Effect.gen(function* () {
        yield* settled
        const frames = Stream.provideService(missedFailure(id), Store, yield* Store)
        yield* Effect.forkScoped(forwardToPush(frames))
        yield* sending.reached
        expect(yield* report).toStrictEqual(heldBy("action"))
        yield* sending.open
        yield* until(atRestNow)
      }).pipe(Effect.scoped, Effect.provide(pushAfter(sending.hold))),
    )
  })

  it("holds the engine while a goal's person is told its pull request can merge", async () => {
    const sending = gate()
    await runFlow(
      [],
      () =>
        Effect.gen(function* () {
          yield* settled
          yield* seedLog(yield* GoalStore, GOAL, AWAITING_MERGE)
          const memory = yield* sweepMemory
          // Green on one head for two passes is what makes it mergeable.
          yield* forgeSweep(memory)
          expect(yield* report).toStrictEqual(ON_GITHUB)
          const second = yield* Effect.fork(forgeSweep(memory))
          yield* sending.reached
          expect(yield* report).toStrictEqual({ ...ON_GITHUB, awake: ["action"] })
          yield* sending.open
          yield* Fiber.join(second)
          expect(yield* report).toStrictEqual(ON_GITHUB)
        }).pipe(Effect.provide(pushAfter(sending.hold))),
      undefined,
      undefined,
      forgeRunning(MERGEABLE, {}),
    )
  })
})

describe("an engine that has just booted", () => {
  it("is held until each actor finished a pass, and counts the forge sweep's", async () => {
    await runFlow([], () =>
      Effect.scoped(
        Effect.gen(function* () {
          const booting = { awake: ["boot"], github: { waits: false, passes: 0 } }
          expect(yield* report).toStrictEqual(booting)
          yield* startGoalWatching
          expect(yield* report).toStrictEqual(booting)

          yield* startConditionSweep
          yield* until(hasPassed("conditions"))
          expect(yield* report).toStrictEqual(booting)

          yield* startForgeSweep
          yield* until(hasPassed("forge"))
          expect(yield* report).toStrictEqual(AT_REST)
        }),
      ),
    )
  })
})

const unreadable = new StoreFailed({ reason: "the disk went" })

type Served = Exclude<Effect.Effect.Context<typeof router>, HttpServerRequest | Scope.Scope>

/** The status a server answers `GET /api/rest` with, a route's own failure included. */
const served = Effect.gen(function* () {
  const runtime = yield* Effect.runtime<Served>()
  const handle = HttpApp.toWebHandlerRuntime(runtime)(router)
  return yield* Effect.promise(async () =>
    handle(new Request("http://localhost/api/rest")).then((response) => response.status),
  )
})

/** `store`, answering that the log of `bad` does not decode. */
const undecodableAt = (store: StoreShape, bad: TrakId): StoreShape => ({
  ...store,
  events: (of) =>
    of === bad
      ? Effect.fail(new StoreUndecodable({ reason: "an event nobody knows" }))
      : store.events(of),
})

describe("a report that cannot be answered", () => {
  it.each(["list", "events"] as const)(
    "fails where the trak store's `%s` cannot be read, rather than reading as at rest",
    async (door) => {
      await runFlow([], (id) =>
        Effect.gen(function* () {
          yield* settled
          yield* composing(id)
          expect(yield* served).toBe(200)
          const store = yield* Store
          const broken = { ...store, [door]: () => Effect.fail(unreadable) }
          expect(yield* Effect.provideService(served, Store, broken)).toBe(500)
        }),
      )
    },
  )

  it("fails where the goal store cannot be read", async () => {
    await runFlow([], () =>
      Effect.gen(function* () {
        yield* settled
        const goals = yield* GoalStore
        const broken = { ...goals, list: () => Effect.fail(unreadable) }
        expect(yield* Effect.provideService(served, GoalStore, broken)).toBe(500)
      }),
    )
  })

  it("leaves out a log that does not decode, and still counts the others", async () => {
    await runFlow([composerHangs()], (id) =>
      Effect.gen(function* () {
        yield* settled
        const bad = TrakId.make("from-a-newer-build")
        yield* composing(bad)
        const store = yield* Store
        const holding = undecodableAt(store, bad)
        expect(yield* Effect.provideService(report, Store, holding)).toStrictEqual(AT_REST)

        yield* startWith(id, Events.trakCreated("Add a flag"))
        yield* turnInFlight(id)
        expect(yield* Effect.provideService(report, Store, holding)).toStrictEqual(heldBy("trak"))
      }),
    )
  })

  it("is refused where the request names a user", async () => {
    await runFlow([], () =>
      Effect.gen(function* () {
        yield* settled
        expect((yield* asked({ [USER_HEADER]: "ada" })).status).toBe(403)
      }),
    )
  })
})
