// A resumed turn whose session cannot be copied into its sandbox: it fails before the CLI is
// spawned, so an older session the sandbox holds is never carried on, copied back over the
// newer one on this machine, or put over the one in the store. A retry resumes the same
// session and copies it in. Every kind of turn that runs in a sandbox is held to it: a
// step's, a composer's, a composer's conversation and a goal composer's.
//
// The homes are in memory, each file with a time of its own that every write moves on, and
// the fake copies whichever side is newer, as the port promises. The scripted CLI adds a line
// to its session in the sandbox each time it is spawned.

import { Effect, Layer, Ref, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { Provider } from "../../src/agent/ports/provider.js"
import { SessionId, type SessionRequest } from "../../src/agent/types/session.js"
import { stageMemoryLayer } from "../../src/vcs/adapters/stage-memory-process.js"
import { StageMemory } from "../../src/vcs/ports/stage-memory.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import { type Event, Events } from "../../src/workflow/domain/event.js"
import { type GoalEvent, GoalEvents, replayGoal } from "../../src/workflow/domain/goal.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { GoalId, type TrakId } from "../../src/workflow/domain/trak.js"
import { Store } from "../../src/workflow/ports/store.js"
import { StoredSessions } from "../../src/workflow/ports/stored-sessions.js"
import { advance, ComposeGoal, ConverseComposer } from "../../src/workflow/runtime.js"
import { composer, runFlowWithAgentLog, step } from "../support/flow.js"
import { act, createAndStart, expectState, human } from "../support/scenario.js"
import { onPrompt, reply, type Turn } from "../support/scripted-agent.js"

const unused = Effect.die("not reached by these turns")
const ELSEWHERE = "a turn in another sandbox"
const COPY_FAILED = /the session could not be copied into the sandbox for .*connection reset/

const fileOf = (id: SessionId | string): string => `sessions/${id}.jsonl`

interface Kept {
  readonly lines: readonly string[]
  readonly at: number
}

/** One sandbox and this machine, each with a home, and the store beside them. */
const twoHomes = () => {
  const sandbox = new Map<string, Kept>()
  const engine = new Map<string, Kept>()
  const store = new Map<string, Kept>()
  const calls: string[] = []
  const state = { now: 0, copyInFails: false }
  const write = (home: Map<string, Kept>, path: string, line: string) => {
    state.now += 1
    home.set(path, { lines: [...(home.get(path)?.lines ?? []), line], at: state.now })
  }
  const copyNewer = (from: Map<string, Kept>, to: Map<string, Kept>, path: string) => {
    const file = from.get(path)
    if (file !== undefined && file.at > (to.get(path)?.at ?? 0)) to.set(path, file)
  }
  const sandboxes: SandboxesShape = {
    inUse: Effect.succeed(true),
    holds: () => Effect.succeed(true),
    placeOf: (path) => Effect.succeed({ trak: "scenario-trak", path }),
    project: Effect.succeed({ trak: "project", path: "/work/team/project" }),
    create: () => unused,
    status: () => unused,
    idOf: () => Effect.succeed(undefined),
    list: unused,
    release: () => unused,
    kill: () => unused,
    expose: () => unused,
    reach: () => unused,
    healthThrough: () => unused,
    transfer: () => unused,
    retried: () => unused,
    place: () => Effect.void,
    write: () => unused,
    collect: () => unused,
    moveOut: () => unused,
    readInside: () => unused,
    stats: () => unused,
    copyHomeBack: (_trak, path) =>
      Effect.sync(() => {
        calls.push(`back ${path}`)
        copyNewer(sandbox, engine, path)
      }),
    copyHomeIn: (_trak, path) =>
      Effect.suspend(() => {
        if (state.copyInFails) {
          return Effect.fail(
            new GitFailed({ op: "copy session into sandbox", reason: "connection reset" }),
          )
        }
        copyNewer(engine, sandbox, path)
        return Effect.succeed(sandbox.has(path))
      }),
    awake: () => Effect.succeed(0),
    lost: () => unused,
    resuming: () => Effect.succeed(false),
    remakeWith: () => unused,
    stopIdleUnder: () => unused,
    waitingBy: () => unused,
    rebuild: () => unused,
    rebuildOf: () => unused,
    leftBehindTo: () => Effect.void,
    asWork: (work) => work,
    shell: () => unused,
  }
  const stored = {
    save: (path: string) =>
      Effect.sync(() => {
        calls.push(`save ${path}`)
        const file = engine.get(path)
        if (file !== undefined) store.set(path, file)
      }),
    restore: (path: string) => Effect.sync(() => copyNewer(store, engine, path)),
  }
  return {
    sandboxes,
    stored,
    /** Every settle, copy back and save asked for, in order. */
    calls,
    /** The session as a turn in another sandbox left it here and in the store. */
    runElsewhere: (id: SessionId) => {
      write(engine, fileOf(id), ELSEWHERE)
      store.set(fileOf(id), engine.get(fileOf(id)) ?? { lines: [], at: 0 })
    },
    failCopyIn: (fails: boolean) => {
      state.copyInFails = fails
    },
    /** Every home without the session. */
    lose: (id: SessionId) => {
      for (const home of [sandbox, engine, store]) home.delete(fileOf(id))
    },
    spawned: (req: SessionRequest) => write(sandbox, fileOf(req.sessionId), "a turn here"),
    linesOf: (id: SessionId) => ({
      sandbox: sandbox.get(fileOf(id))?.lines,
      engine: engine.get(fileOf(id))?.lines,
      store: store.get(fileOf(id))?.lines,
    }),
  }
}
type Homes = ReturnType<typeof twoHomes>

/** A flow whose every turn runs in `homes`' sandbox and keeps its session there. */
const sandboxed = (
  homes: Homes,
  turns: readonly Turn[],
  body: Parameters<typeof runFlowWithAgentLog>[1],
) =>
  runFlowWithAgentLog(turns, (id, agentLog, checksLog, repoDir) =>
    Effect.updateService(
      body(id, agentLog, checksLog, repoDir).pipe(
        Effect.provide(
          Layer.merge(
            Layer.succeed(Sandboxes, homes.sandboxes),
            Layer.succeed(StoredSessions, homes.stored),
          ),
        ),
      ),
      Provider,
      (registry) => ({
        ...registry,
        run: (req: SessionRequest) =>
          Stream.unwrap(
            Effect.sync(() => {
              homes.spawned(req)
              return registry.run(req)
            }),
          ),
        sessionFileFor: (_model: string, _cwd: string, session: SessionId) => fileOf(session),
        settleSession: (_req: SessionRequest, session: SessionId) =>
          Effect.sync(() => void homes.calls.push(`settle ${fileOf(session)}`)),
      }),
    ),
  )

/** A person's message and the conversation turn it is owed, each put on `log`. */
const conversation = (id: TrakId, log: Event[], session: SessionId) =>
  Effect.gen(function* () {
    log.push(Events.composerAsked(`m${String(log.length)}`, "Why?"))
    const announced = yield* Ref.make<SessionId | undefined>(undefined)
    const heard = yield* Ref.make<readonly string[]>([])
    const trak = replayHistory(id, log)
    const ended = yield* ConverseComposer(trak, undefined, session, announced, heard)
    log.push(ended)
    return ended
  })

/** One turn of the goal as `log` stands, whose ending goes on it. */
const goalTurn = (log: GoalEvent[], session: SessionId) =>
  Effect.gen(function* () {
    const goal = replayGoal(GoalId.make("g1"), log)
    if (goal === undefined) return yield* Effect.die("the goal did not replay")
    const announced = yield* Ref.make<SessionId | undefined>(undefined)
    const ended = yield* ComposeGoal(goal, undefined, goal.session ?? session, announced)
    log.push(ended)
    return ended
  })

/** Every note on the trak's transcript. */
const notesOf = (id: TrakId) =>
  Effect.map(
    Effect.flatMap(Store, (store) => store.transcript(id)),
    (entries) => entries.flatMap((e) => (e._tag === "Note" ? [e.text] : [])),
  )

/** What every home holds once a retry has carried on the newer session. */
const carriedOn = ["a turn here", ELSEWHERE, "a turn here"]
const everywhere = (lines: readonly string[]) => ({ sandbox: lines, engine: lines, store: lines })
/** The older copy left in the sandbox, and the newer one kept here and in the store. */
const untouched = {
  sandbox: ["a turn here"],
  engine: ["a turn here", ELSEWHERE],
  store: ["a turn here", ELSEWHERE],
}

describe.each([
  {
    turn: "a step's turn",
    position: 1,
    rests: "AwaitingHuman",
    first: [composer("work"), step(1, "work", reply.artifact("v1"))],
  },
  { turn: "a composer turn", position: 0, rests: "AwaitingProposal", first: [composer("work")] },
] as const)(
  "$turn whose session cannot be copied into the sandbox",
  ({ position, rests, first }) => {
    it("fails unspawned, leaves the newer session alone, and carries it on at a retry", async () => {
      const homes = twoHomes()
      const answer =
        position === 0
          ? reply.proposal("Again", [{ agent: "work", instruction: "Do it." }])
          : reply.artifact("v2")
      await sandboxed(
        homes,
        [...first, { label: "retried", when: (r) => r.resumeFrom !== undefined, reply: answer }],
        (id, agentLog) =>
          Effect.gen(function* () {
            yield* position === 0
              ? advance(id, Events.trakCreated("Add a --json flag", undefined, "manual"))
              : createAndStart(id, "Add a --json flag")
            const before = (yield* agentLog).requests
            const session = before.at(-1)?.sessionId ?? SessionId.make("none")
            homes.runElsewhere(session)
            homes.failCopyIn(true)
            homes.calls.length = 0

            const failed = yield* act(id, position, human.chat("why only list?"))
            expect(failed.state).toMatchObject({ _tag: "Failed", kind: "provider" })
            expect(failed.state._tag === "Failed" ? failed.state.error : "").toMatch(COPY_FAILED)
            expect((yield* agentLog).requests).toHaveLength(before.length)
            expect(homes.calls).toEqual([])
            expect(homes.linesOf(session)).toEqual(untouched)

            homes.failCopyIn(false)
            expectState(yield* advance(id, Events.restarted(undefined)), rests, position)
            const { requests } = yield* agentLog
            expect(requests).toHaveLength(before.length + 1)
            expect(requests.at(-1)).toMatchObject({ sessionId: session, resumeFrom: session })
            expect(homes.linesOf(session)).toEqual(everywhere(carriedOn))
          }),
      )
    })
  },
)

describe("a composer's conversation whose session cannot be copied into the sandbox", () => {
  it("ends failed and unspawned, and the next one carries on the newer session", async () => {
    const homes = twoHomes()
    await sandboxed(
      homes,
      [composer("work"), onPrompt(/./, "It covers the list only.", "conversation")],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* advance(id, Events.trakCreated("Add a --json flag", undefined, "manual"))
          const log = [...(yield* (yield* Store).events(id))]
          const session = replayHistory(id, log).composerSession ?? SessionId.make("none")
          const converse = conversation(id, log, session)
          homes.runElsewhere(session)
          homes.failCopyIn(true)
          homes.calls.length = 0

          const failed = yield* converse
          expect(failed).toMatchObject({ _tag: "ComposerConversed", sessionId: session })
          expect(failed._tag === "ComposerConversed" ? failed.failed : "").toMatch(COPY_FAILED)
          expect((yield* agentLog).requests).toHaveLength(1)
          expect(homes.calls).toEqual([])
          expect(homes.linesOf(session)).toEqual(untouched)

          homes.failCopyIn(false)
          expect(yield* converse).not.toHaveProperty("failed")
          expect((yield* agentLog).requests.at(-1)?.resumeFrom).toBe(session)
          expect(homes.linesOf(session)).toEqual(everywhere(carriedOn))
        }).pipe(Effect.orDie),
    )
  })
})

describe("a goal composer's turn whose session cannot be copied into the sandbox", () => {
  it("fails unspawned, and a retry carries on the newer session", async () => {
    const homes = twoHomes()
    const answers = ["first", "second"].map((label) => onPrompt(/./, "Nothing to do yet.", label))
    await sandboxed(homes, answers, (_id, agentLog) =>
      Effect.gen(function* () {
        const session = SessionId.make("00000000-0000-4000-8000-0000000000aa")
        const log = [GoalEvents.asked("Make search work", ["smart"])]
        const turn = goalTurn(log, session)
        yield* turn
        homes.runElsewhere(session)
        homes.failCopyIn(true)
        homes.calls.length = 0

        log.push(GoalEvents.acted({ _tag: "Chat", message: "Anything yet?" }))
        const failed = yield* turn
        expect(failed._tag === "GoalTurnFailed" ? failed.reason : "").toMatch(COPY_FAILED)
        expect((yield* agentLog).requests).toHaveLength(1)
        expect(homes.calls).toEqual([])
        expect(homes.linesOf(session)).toEqual(untouched)

        homes.failCopyIn(false)
        log.push(GoalEvents.acted({ _tag: "Retry" }))
        expect(yield* turn).toMatchObject({ _tag: "GoalTurnEnded", sessionId: session })
        expect((yield* agentLog).requests.at(-1)?.resumeFrom).toBe(session)
        expect(homes.linesOf(session)).toEqual(everywhere(carriedOn))
      }).pipe(Effect.orDie),
    )
  })
})

describe("a resumed turn whose session neither side holds", () => {
  it("says so on the transcript and runs", async () => {
    const homes = twoHomes()
    await sandboxed(
      homes,
      [
        composer("work"),
        step(1, "work", reply.artifact("v1")),
        onPrompt(/why only list/, reply.prose("The others take no options."), "ask"),
      ],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* createAndStart(id, "Add a --json flag")
          const session = (yield* agentLog).requests.at(-1)?.sessionId ?? SessionId.make("none")
          homes.lose(session)
          expectState(yield* act(id, 1, human.chat("why only list?")), "AwaitingHuman", 1)
          expect((yield* agentLog).requests.at(-1)?.resumeFrom).toBe(session)
          expect(yield* notesOf(id)).toContain(
            `The session ${session} has no file at ~/${fileOf(session)} on this machine or in the sandbox, so this turn has nothing to resume.`,
          )
        }),
    )
  })
})

/** Each stage `StageMemory` lists after the first `from`, as `<name> <outcome>`. */
const stagesAfter = (from: number) =>
  Effect.map(
    Effect.flatMap(StageMemory, (memory) => memory.recent),
    (all) => all.slice(from).map((s) => `${s.trak} ${s.stage} ${s.outcome}`),
  )
const listed = (rows: readonly string[]) => rows.map((row) => `scenario-trak ${row}`)
const READY = ["MakingReady done", "BuildingRequest done"]

describe("the stages a resumed turn in a sandbox lists", () => {
  it("name the wake, the store and the copy in, under the turn's own trak", async () => {
    const homes = twoHomes()
    await sandboxed(
      homes,
      [
        composer("work"),
        step(1, "work", reply.artifact("v1")),
        onPrompt(/why only list/, reply.prose("The others take no options."), "ask"),
        onPrompt(/./, "It covers the list only.", "conversation"),
      ],
      (id) =>
        Effect.gen(function* () {
          yield* createAndStart(id, "Add a --json flag")
          const session = SessionId.make("00000000-0000-4000-8000-0000000000aa")
          const { recent } = yield* StageMemory
          const first = (yield* recent).length
          homes.failCopyIn(true)
          yield* act(id, 1, human.chat("why only list?"))
          const woken = ["WakingSandbox done", "TakingSessionFromStore done"]
          expect(yield* stagesAfter(first)).toEqual(
            listed([...READY, ...woken, "CopyingSessionIn failed", "PreparingTurn failed"]),
          )

          homes.failCopyIn(false)
          const second = (yield* recent).length
          yield* advance(id, Events.restarted(undefined))
          const carried = [...READY, ...woken, "CopyingSessionIn done", "PreparingTurn done"]
          expect(yield* stagesAfter(second)).toEqual(listed(carried))

          // A conversation turn before the trak has a checkout runs in the project's sandbox.
          const third = (yield* recent).length
          const log: Event[] = [Events.trakCreated("Add a --json flag", undefined, "manual")]
          log.push(Events.composerConversed(session, [], undefined))
          yield* conversation(id, log, session)
          expect(yield* stagesAfter(third)).toEqual(listed(carried))
        }).pipe(Effect.provide(stageMemoryLayer(() => ({})))),
    )
  })

  it("are none for a goal composer's, which has no trak", async () => {
    const answers = ["first", "second"].map((label) => onPrompt(/./, "Nothing to do yet.", label))
    await sandboxed(twoHomes(), answers, () =>
      Effect.gen(function* () {
        const log = [GoalEvents.asked("Make search work", ["smart"])]
        const turn = goalTurn(log, SessionId.make("00000000-0000-4000-8000-0000000000aa"))
        yield* turn
        log.push(GoalEvents.acted({ _tag: "Chat", message: "Anything yet?" }))
        yield* turn
        expect(yield* stagesAfter(0)).toEqual([])
      }).pipe(Effect.provide(stageMemoryLayer(() => ({}))), Effect.orDie),
    )
  })
})
