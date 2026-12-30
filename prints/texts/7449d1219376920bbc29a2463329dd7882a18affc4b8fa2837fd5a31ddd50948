// A trak's composer turn before its checkout, under an external store: the turn runs in the
// project's sandbox, and so does the env script it is handed. Captured on this machine,
// the dump of the engine's whole environment would reach the sandbox as the turn's
// explicit `env`, and `--runners-only` would refuse the capture outright.
//
// A goal's composer turn there starts the project's sandbox before it opens the tunnel to
// its tools: the runner refuses `reach` on a stopped sandbox, and the turn then runs
// without them.
//
// A `Connection` server the host lists reaches that turn as the engine's route for the goal,
// under the goal's own token, and never as the stdio proxy, whose `env` holds the engine's
// key to the host. On this machine the proxy is what the turn is handed. A trak composer's
// two turns before the checkout are held to the same, with the trak's routes and token.
//
// No engine path composes a trak with no checkout, so this calls `Compose` itself, on a
// trak that has none, with `Sandboxes` naming the project's place and an `Environment`
// that records where each capture was asked to run. That a capture placed in the
// project runs in its sandbox is for whatever provides the sandbox to test, against a real
// container.

import { Effect, Either, Layer, Ref } from "effect"
import { McpServer, SessionId, type SessionRequest } from "../../src/agent/types/session.js"
import { describe, expect, it } from "vitest"
import type { ProcessSpec } from "../../src/agent/ports/process.js"
import { goalToken, trakToken } from "../../src/app/guard.js"
import {
  goalToolsServer,
  type Hosting,
  reachedTools,
  trakToolsServer,
} from "../../src/app/hosting.js"
import { MemoryTurnToolsLayer } from "../../src/workflow/adapters/turn-tools-memory.js"
import { DeclaredServer } from "../../src/workflow/domain/mcp-servers.js"
import { GoalStore } from "../../src/workflow/ports/goal-store.js"
import { Store } from "../../src/workflow/ports/store.js"
import { Command } from "../../src/workflow/domain/decide.js"
import { emptyTrak } from "../../src/workflow/domain/trak.js"
import { Triggers } from "../../src/workflow/domain/trigger.js"
import { Environment } from "../../src/workflow/ports/environment.js"
import { GoalEvents, replayGoal } from "../../src/workflow/domain/goal.js"
import { GoalId, TrakId, UserId } from "../../src/workflow/domain/trak.js"
import { Compose, ComposeGoal, ConverseComposer } from "../../src/workflow/runtime.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { composer, runFlowWithAgentLog } from "../support/flow.js"
import { onPrompt } from "../support/scripted-agent.js"
import {
  type ConnectionAsk,
  fakeProxy,
  hostListing,
  inheritedEnvironment,
} from "../support/scripted-environment.js"

/** The cache checkout's path, where the project's sandbox holds its checkout. */
const CACHE = "/work/team/project"

const unused = Effect.die("not reached by a composer turn before its checkout")

/** An external store's project place, and no trak's checkout in a sandbox. */
const projectPlaced: SandboxesShape = {
  inUse: Effect.succeed(true),
  holds: () => Effect.succeed(true),
  placeOf: () => Effect.succeed(undefined),
  project: Effect.succeed({ trak: "project", path: CACHE }),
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
  place: () => unused,
  write: () => unused,
  collect: () => unused,
  moveOut: () => unused,
  readInside: () => unused,
  stats: () => unused,
  copyHomeBack: () => Effect.void,
  copyHomeIn: () => unused,
  awake: () => unused,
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

/** One capture: the directory it was asked in, and the placement laid on its spawn. */
interface Captured {
  readonly cwd: string
  readonly placed: Pick<ProcessSpec, "inProject" | "passOnly"> | undefined
}

/** An env script that leaves `FROM_SCRIPT` exported, and every capture asked of it. */
const recording = (asked: Ref.Ref<readonly Captured[]>) =>
  Layer.effect(
    Environment,
    Effect.map(Environment, (inherited) => ({
      ...inherited,
      capture: (cwd: string, _onStage: unknown, placed?: Captured["placed"]) =>
        Effect.as(
          Ref.update(asked, (all) => [...all, { cwd, placed }]),
          {
            FROM_SCRIPT: "1",
          },
        ),
    })),
  ).pipe(Layer.provide(inheritedEnvironment))

describe("a trak's composer turn before its checkout, under an external store", () => {
  it("captures its env script in the project's sandbox, where the turn runs", async () => {
    const asked = Effect.runSync(Ref.make<readonly Captured[]>([]))
    await runFlowWithAgentLog(
      [composer("work")],
      (id, agentLog) =>
        Effect.gen(function* () {
          const trak = { ...emptyTrak(id), description: "Add a --json flag" }
          expect(trak.worktree).toBeUndefined()
          yield* Compose(
            trak,
            Command.Compose({ description: trak.description, trigger: Triggers.initial() }),
          ).pipe(Effect.provideService(Sandboxes, projectPlaced), Effect.orDie)

          expect(yield* Ref.get(asked)).toEqual([{ cwd: CACHE, placed: { inProject: true } }])
          const [request] = (yield* agentLog).requests
          expect(request?.cwd).toBe(CACHE)
          expect(request?.inProject).toBe(true)
          expect(request?.env).toMatchObject({ FROM_SCRIPT: "1" })
        }),
      undefined,
      undefined,
      undefined,
      undefined,
      recording(asked),
    )
  })
})

describe("a goal's composer turn under an external store", () => {
  it("starts the project's sandbox before it opens the tunnel to its tools", async () => {
    const order = Effect.runSync(Ref.make<readonly string[]>([]))
    const said = (what: string) => Ref.update(order, (all) => [...all, what])
    const sandboxes: SandboxesShape = {
      ...projectPlaced,
      place: (at, files, replace) =>
        said(`place ${at.trak} ${at.path} ${String(files.size)} ${String(replace)}`),
    }
    const tools = {
      here: McpServer.Http({ url: "http://127.0.0.1:1/here" }),
      reached: {
        tools: McpServer.Http({ url: "http://127.0.0.1:1/reached" }),
        connection: () => McpServer.Http({ url: "http://127.0.0.1:1/reached/server" }),
        reach: () => said("reach"),
      },
    }
    await runFlowWithAgentLog([onPrompt(/./, "Nothing to do yet.", "goal composer")], () =>
      Effect.gen(function* () {
        const id = GoalId.make("g1")
        const goal = replayGoal(id, [GoalEvents.asked("Make search work", ["smart"])])
        if (goal === undefined) return yield* Effect.die("the goal did not replay")
        const announced = yield* Ref.make<SessionId | undefined>(undefined)
        yield* ComposeGoal(goal, tools, SessionId.make("s1"), announced).pipe(
          Effect.provideService(Sandboxes, sandboxes),
        )

        expect(yield* Ref.get(order)).toEqual([`place project ${CACHE} 0 false`, "reach"])
      }),
    )
  })
})

const LINEAR = DeclaredServer.Connection({ name: "linear", url: "https://mcp.linear.app/mcp" })
/** What `hostListing` hands for `LINEAR`, with its key to the host as `ORK_MCP_KEY`. */
const PROXY = fakeProxy({ connection: "linear", url: LINEAR.url, key: "k", host: "h" })
const HOSTING: Hosting = { engine: "http://127.0.0.1:4141", token: "the boot's token" }
const NO_ROUTE =
  "MCP server `linear` was left out of this turn: the engine has no route to it from this turn's sandbox."

/** The project's sandbox, up, with the engine answering through its tunnel. */
const up: SandboxesShape = {
  ...projectPlaced,
  place: () => Effect.void,
  reach: () => Effect.succeed({ pid: 1 }),
  healthThrough: () => Effect.void,
}

describe("a `Connection` server on a goal's composer turn", () => {
  const GOAL = GoalId.make("g1")

  /** What one turn was sent, and its lines about servers left out; no `sandboxes` is this machine. */
  const turnUnder = async (sandboxes: SandboxesShape | undefined, hosting: Hosting | undefined) => {
    const seen = Effect.runSync(
      Ref.make<{
        readonly request?: SessionRequest
        readonly notes: readonly string[]
        readonly waits: number
      }>({ notes: [], waits: 0 }),
    )
    await runFlowWithAgentLog(
      [{ ...onPrompt(/./, "Nothing to do yet.", "goal composer"), waits: [3, 2] }],
      (_id, agentLog) =>
        Effect.gen(function* () {
          const goal = replayGoal(GOAL, [GoalEvents.asked("Make search work", ["smart"])])
          if (goal === undefined) return yield* Effect.die("the goal did not replay")
          const announced = yield* Ref.make<SessionId | undefined>(undefined)
          const tools = yield* goalToolsServer(process.cwd(), hosting).pipe(
            Effect.provideService(Sandboxes, sandboxes ?? projectPlaced),
          )
          const turn = ComposeGoal(goal, tools?.(GOAL), SessionId.make("s1"), announced)
          yield* sandboxes === undefined ? turn : Effect.provideService(turn, Sandboxes, sandboxes)
          const [request] = (yield* agentLog).requests
          const entries = yield* (yield* GoalStore).transcript(GOAL)
          yield* Ref.set(seen, {
            ...(request === undefined ? {} : { request }),
            notes: entries.flatMap((e) =>
              e._tag === "Note" && e.text.startsWith("MCP server") ? [e.text] : [],
            ),
            waits: entries.filter((e) => e._tag === "Note" && e.text === "Waiting").length,
          })
        }).pipe(Effect.orDie),
      undefined,
      undefined,
      undefined,
      undefined,
      hostListing(Either.right([LINEAR])),
    )
    return Effect.runSync(Ref.get(seen))
  }

  it("keeps one line per stretch of waiting on the goal's transcript", async () => {
    expect((await turnUnder(undefined, undefined)).waits).toBe(2)
  })

  it("is the goal's own route in the project's sandbox, with the proxy and its key nowhere", async () => {
    const { request, notes } = await turnUnder(up, HOSTING)
    const headers = { authorization: `Bearer ${goalToken(HOSTING.token, GOAL)}` }
    expect(request?.inProject).toBe(true)
    expect(request?.mcpServers).toEqual({
      linear: McpServer.Http({ url: "http://127.0.0.1:4141/api/goals/g1/mcp/linear", headers }),
      "orkestra-goal": McpServer.Http({ url: "http://127.0.0.1:4141/api/goals/g1/mcp", headers }),
    })
    const sent = JSON.stringify(request)
    expect(sent).not.toContain("ORK_MCP_KEY")
    expect(sent).not.toContain("mcp-proxy")
    expect(notes).toEqual([])
  })

  it("is left out with a line in the sandbox where no engine is listening to route it", async () => {
    const { request, notes } = await turnUnder(up, undefined)
    expect(request?.inProject).toBe(true)
    expect(request?.mcpServers).toBeUndefined()
    expect(notes).toEqual([NO_ROUTE])
  })

  it("is the stdio proxy on this machine", async () => {
    const { request } = await turnUnder(undefined, HOSTING)
    expect(request?.inProject).toBeUndefined()
    expect(request?.mcpServers).toMatchObject({ linear: PROXY })
  })
})

describe.each([
  { turn: "compose", side: "reads" },
  { turn: "conversation", side: "composer" },
] as const)("a trak composer's $turn turn before its checkout", ({ turn, side }) => {
  const OWNER = UserId.make("ada")

  /**
   * What the turn was sent, its lines about servers left out, what it asked of the sandbox,
   * in order, and what it asked of the host. No `sandboxes` is this machine.
   */
  const turnUnder = async (sandboxes: SandboxesShape | undefined, hosting: Hosting | undefined) => {
    const order = Effect.runSync(Ref.make<readonly string[]>([]))
    const heard = Effect.runSync(Ref.make<readonly ConnectionAsk[]>([]))
    const sent = Effect.runSync(
      Ref.make<{ readonly request?: SessionRequest; readonly notes: readonly string[] }>({
        notes: [],
      }),
    )
    const said = (what: string) => Ref.update(order, (all) => [...all, what])
    const watched: SandboxesShape = {
      ...(sandboxes ?? projectPlaced),
      place: (at) => said(`place ${at.trak} ${at.path}`),
      reach: (name, port) => Effect.as(said(`reach ${name} ${String(port)}`), { pid: 1 }),
      healthThrough: (name, port) => said(`health ${name} ${String(port)}`),
    }
    await runFlowWithAgentLog(
      [turn === "compose" ? composer("work") : onPrompt(/./, "Nothing to do yet.", "conversation")],
      (id, agentLog) =>
        Effect.gen(function* () {
          const trak = { ...emptyTrak(id), description: "Add a --json flag", owner: OWNER }
          const shim = yield* trakToolsServer(process.cwd(), hosting)
          const reached = yield* reachedTools(hosting).pipe(
            Effect.provideService(Sandboxes, watched),
          )
          const announced = yield* Ref.make<SessionId | undefined>(undefined)
          const read = yield* Ref.make<readonly string[]>([])
          const run = (
            turn === "compose"
              ? Compose(
                  trak,
                  Command.Compose({ description: trak.description, trigger: Triggers.initial() }),
                )
              : ConverseComposer(trak, shim?.(id), SessionId.make("s1"), announced, read)
          ).pipe(Effect.provide(MemoryTurnToolsLayer(shim, reached)))
          yield* sandboxes === undefined ? run : Effect.provideService(run, Sandboxes, watched)
          const [request] = (yield* agentLog).requests
          const entries = yield* (yield* Store).transcript(id)
          yield* Ref.set(sent, {
            ...(request === undefined ? {} : { request }),
            notes: entries.flatMap((e) =>
              e._tag === "Note" && e.text.startsWith("MCP server") ? [e.text] : [],
            ),
          })
        }).pipe(Effect.orDie),
      undefined,
      undefined,
      undefined,
      undefined,
      hostListing(Either.right([LINEAR]), {}, heard),
    )
    return {
      ...Effect.runSync(Ref.get(sent)),
      order: Effect.runSync(Ref.get(order)),
      heard: Effect.runSync(Ref.get(heard)),
    }
  }

  it("is handed the trak's own routes in the project's sandbox, with the proxy and its key nowhere", async () => {
    const { request, notes, heard } = await turnUnder(up, HOSTING)
    const url = "http://127.0.0.1:4141/api/traks/scenario-trak/mcp"
    const headers = {
      authorization: `Bearer ${trakToken(HOSTING.token, TrakId.make("scenario-trak"))}`,
    }
    expect(request?.inProject).toBe(true)
    expect(request?.mcpServers).toEqual({
      linear: McpServer.Http({ url: `${url}/linear`, headers }),
      "orkestra-trak": McpServer.Http({
        url: `${url}?as=${side}`,
        headers,
        timeoutSeconds: 24 * 60 * 60,
      }),
    })
    const sent = JSON.stringify(request)
    expect(sent).not.toContain("ORK_MCP_KEY")
    expect(sent).not.toContain("mcp-proxy")
    expect(notes).toEqual([])
    expect(new Set(heard.map((h) => h.owner))).toEqual(new Set([OWNER]))
  })

  it("starts the project's sandbox, then holds the tunnel into it", async () => {
    const { order } = await turnUnder(up, HOSTING)
    expect(order).toEqual([`place project ${CACHE}`, "reach project 4141", "health project 4141"])
  })

  it("is handed no server in the sandbox where no engine is listening to route one", async () => {
    const { request, notes } = await turnUnder(up, undefined)
    expect(request?.inProject).toBe(true)
    expect(request?.mcpServers).toBeUndefined()
    expect(notes).toEqual([NO_ROUTE])
  })

  it("is handed the stdio proxy and the shim on this machine, and opens no tunnel", async () => {
    const { request, order } = await turnUnder(undefined, HOSTING)
    expect(request?.inProject).toBeUndefined()
    expect(request?.mcpServers).toMatchObject({
      linear: PROXY,
      "orkestra-trak": { _tag: "Stdio", args: ["trak-tools"], env: { ORK_TRAK_AS: side } },
    })
    expect(order).toEqual([])
  })
})
