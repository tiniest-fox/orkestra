// The routes only a turn's own session dials — a trak's and a goal's `/tools` and `/mcp` —
// over the real guard and the whole router: a request naming a person is refused before
// anything runs, whatever they hold, and one naming nobody is answered as a session's.

import { createServer } from "node:http"
import { Effect, Either, Ref } from "effect"
import { describe, expect, it } from "vitest"
import * as Router from "@effect/platform/HttpRouter"
import * as ServerRequest from "@effect/platform/HttpServerRequest"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import { USER_HEADER } from "../../src/app/access.js"
import { goalToken, makeGuard, trakToken } from "../../src/app/guard.js"
import { apiRouter } from "../../src/app/server.js"
import { Events } from "../../src/workflow/domain/event.js"
import { GoalEvents } from "../../src/workflow/domain/goal.js"
import { DeclaredServer } from "../../src/workflow/domain/mcp-servers.js"
import { GoalId, TrakId, UserId } from "../../src/workflow/domain/trak.js"
import { GoalStore } from "../../src/workflow/ports/goal-store.js"
import { Store } from "../../src/workflow/ports/store.js"
import { type FlowBody, runFlowWithAgentLog } from "../support/flow.js"
import { hostOf } from "../support/hosted-people.js"
import { library } from "../support/library.js"
import { type ConnectionAsk, HOST_TOKEN, hostListing } from "../support/scripted-environment.js"
import { seedLog } from "../support/seed.js"
import { freshSessionsFile } from "../support/sessions-file.js"

const TOKEN = "0123456789abcdef0123456789abcdef"

const OWNER = UserId.make("gh:1")
const WATCHER = UserId.make("gh:2")
const DRIVER = UserId.make("gh:3")
const STRANGER = UserId.make("gh:4")

const TRAK = TrakId.make("t")
const GOAL = GoalId.make("g")

/** A trak and a goal of `OWNER`'s, each shared with a watcher and a driver. */
const seeded = Effect.gen(function* () {
  yield* seedLog(yield* Store, TRAK, [
    Events.trakCreated("Post the summary", undefined, "manual", false, OWNER),
    Events.shareChanged(WATCHER, "watch"),
    Events.shareChanged(DRIVER, "drive"),
  ])
  yield* seedLog(yield* GoalStore, GOAL, [
    GoalEvents.asked("Post the summary", ["smart"], undefined, OWNER),
    GoalEvents.shareChanged(WATCHER, "watch"),
    GoalEvents.shareChanged(DRIVER, "drive"),
  ])
})

/** Both logs, whole: what a refusal must leave as it found. */
const logs = Effect.gen(function* () {
  return [yield* (yield* Store).events(TRAK), yield* (yield* GoalStore).events(GOAL)]
})

type Row = readonly [method: string, path: string, body: unknown, session: number]

/** Every method the routes under `item` answer, a body it takes, and what a session gets. */
const routesOf = (item: string): readonly Row[] => [
  ["GET", `${item}/tools`, undefined, 200],
  ["POST", `${item}/tools/list_traks`, { call: "c1", arguments: {} }, 200],
  ["GET", `${item}/mcp`, undefined, 405],
  ["POST", `${item}/mcp`, { jsonrpc: "2.0", id: 1, method: "ping" }, 200],
  ["GET", `${item}/mcp/linear`, undefined, 200],
  ["POST", `${item}/mcp/linear`, { jsonrpc: "2.0", id: 1, method: "tools/list" }, 200],
  ["DELETE", `${item}/mcp/linear`, undefined, 200],
]
const TRAK_ROUTES = routesOf("/api/traks/t")
const GOAL_ROUTES = routesOf("/api/goals/g")
const ROUTES = [...TRAK_ROUTES, ...GOAL_ROUTES]

const toConnection = ([, path]: Row): boolean => path.endsWith("/mcp/linear")

/** What the host sends: the engine's own bearer, and the person it names, if any. */
const asHost = (user?: UserId): Record<string, string> => ({
  authorization: `Bearer ${TOKEN}`,
  ...(user === undefined ? {} : { [USER_HEADER]: user }),
})

/** One request through the guard of an engine with a passphrase set, and the whole router. */
const send = ([method, path, body]: Row, headers: Record<string, string>) =>
  Effect.gen(function* () {
    const guard = yield* makeGuard({
      passphrase: "correct horse battery staple",
      token: TOKEN,
      sessions: freshSessionsFile(),
    })
    const later = Router.empty.pipe(
      Router.get("/api/traks/:id/tools/later/route", ServerResponse.empty({ status: 200 })),
      Router.get("/api/goals/:id/mcp/later/route", ServerResponse.empty({ status: 200 })),
      Router.get("/api/traks/:id/toolset", ServerResponse.empty({ status: 200 })),
    )
    const request = new Request(`http://localhost${path}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    return yield* Effect.provideService(
      guard(apiRouter({ routes: later })),
      ServerRequest.HttpServerRequest,
      ServerRequest.fromWeb(request),
    )
  }).pipe(Effect.scoped, Effect.orDie)

/**
 * `body` over the seeded trak and goal, on a host that lists `linear`. Answers what the host
 * was asked, and the `authorization` of each request the MCP server was sent.
 */
const serving = async (body: ReturnType<FlowBody>) => {
  const sent: string[] = []
  const upstream = createServer((req, res) => {
    sent.push(req.headers.authorization ?? "")
    res.writeHead(200, { "content-type": "application/json" })
    res.end('{"jsonrpc":"2.0","id":1,"result":{}}')
  })
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve))
  const address = upstream.address()
  const port = typeof address === "object" && address !== null ? address.port : 0
  const url = `http://127.0.0.1:${String(port)}/mcp`
  const heard = Effect.runSync(Ref.make<readonly ConnectionAsk[]>([]))
  try {
    await runFlowWithAgentLog(
      [],
      () => hostOf([], Effect.zipRight(seeded, body)),
      library(),
      undefined,
      undefined,
      undefined,
      hostListing(Either.right([DeclaredServer.Connection({ name: "linear", url })]), {}, heard),
    )
  } finally {
    await new Promise<void>((resolve) => upstream.close(() => resolve()))
  }
  return { sent, asked: Effect.runSync(Ref.get(heard)) }
}

/** Each of `rows` sent with `headers`, as `METHOD path status`. */
const statuses = (rows: readonly Row[], headers: Record<string, string>) =>
  Effect.forEach(rows, (row) =>
    Effect.map(send(row, headers), (r) => `${row[0]} ${row[1]} ${String(r.status)}`),
  )

const all = (rows: readonly Row[], status: number): readonly string[] =>
  rows.map(([method, path]) => `${method} ${path} ${String(status)}`)

const asSession = (rows: readonly Row[]): readonly string[] =>
  rows.map(([method, path, , status]) => `${method} ${path} ${String(status)}`)

/** What the host hears when each `Connection` row is forwarded: its list, then a token. */
const askedAsOwner = (rows: readonly Row[]): readonly ConnectionAsk[] =>
  rows.filter(toConnection).flatMap(() => [
    { ask: "servers", owner: OWNER },
    { ask: "token", owner: OWNER },
  ])

const sentAsOwner = (rows: readonly Row[]): readonly string[] =>
  rows.filter(toConnection).map(() => `Bearer ${HOST_TOKEN}`)

describe("a request naming a person, on a route a turn's session dials", () => {
  it.each([
    ["who holds watch", WATCHER],
    ["who holds drive", DRIVER],
    ["who owns the item", OWNER],
    ["who does not see the item", STRANGER],
  ])("is refused for one %s, before anything runs", async (_, user) => {
    const { sent, asked } = await serving(
      Effect.gen(function* () {
        const before = yield* logs
        expect(yield* statuses(ROUTES, asHost(user))).toEqual(all(ROUTES, 403))
        expect(yield* logs).toEqual(before)
      }),
    )
    expect({ sent, asked }).toEqual({ sent: [], asked: [] })
  })

  it("is refused however the path is spelled, by the route the router matched", async () => {
    const spelled: readonly Row[] = [
      "//api//traks/t/mcp/linear",
      "/API/Traks/t/MCP/linear",
      "/api/traks/t/%6Dcp/linear",
      "/api/goals/g/mcp/linear/",
      "/api/goals/g/%74ools",
    ].map((path) => ["GET", path, undefined, 200])
    await serving(
      Effect.gen(function* () {
        expect(yield* statuses(spelled, asHost(WATCHER))).toEqual(all(spelled, 403))
        // Each spelling does reach its route: a session's request is answered there.
        expect(yield* statuses(spelled, asHost())).toEqual(asSession(spelled))
      }),
    )
  })

  it("is refused on a route added later under the prefixes, and on no neighbor of theirs", async () => {
    const later: readonly Row[] = [
      ["GET", "/api/traks/t/tools/later/route", undefined, 200],
      ["GET", "/api/goals/g/mcp/later/route", undefined, 200],
    ]
    const beside: readonly Row[] = [
      ["GET", "/api/traks/t/toolset", undefined, 200],
      ["GET", "/api/traks/t", undefined, 200],
      ["GET", "/api/goals/g", undefined, 200],
    ]
    await serving(
      Effect.gen(function* () {
        expect(yield* statuses(later, asHost(OWNER))).toEqual(all(later, 403))
        expect(yield* statuses(later, asHost())).toEqual(asSession(later))
        expect(yield* statuses(beside, asHost(WATCHER))).toEqual(asSession(beside))
      }),
    )
  })
})

describe("a session's request, on the same routes", () => {
  it("is answered when it names nobody, and reaches the MCP server with the owner's token", async () => {
    const { sent, asked } = await serving(
      Effect.gen(function* () {
        expect(yield* statuses(ROUTES, asHost())).toEqual(asSession(ROUTES))
      }),
    )
    expect(sent).toEqual(sentAsOwner(ROUTES))
    expect(asked).toEqual(askedAsOwner(ROUTES))
  })

  it.each([
    ["trak", TRAK_ROUTES, trakToken(TOKEN, TRAK)],
    ["goal", GOAL_ROUTES, goalToken(TOKEN, GOAL)],
  ] as const)(
    "is answered on a %s's own token whatever user header it carries",
    async (_, rows, token) => {
      const headers = { authorization: `Bearer ${token}`, [USER_HEADER]: WATCHER }
      const { sent, asked } = await serving(
        Effect.gen(function* () {
          expect(yield* statuses(rows, headers)).toEqual(asSession(rows))
        }),
      )
      expect(sent).toEqual(sentAsOwner(rows))
      expect(asked).toEqual(askedAsOwner(rows))
    },
  )
})
