// Who sees, presses and reads each trak and goal — the port every surface that hides work
// asks, so the rule lives behind one tag: the gate in front of the per-item routes, the
// lists, the stream, push, the level each press needs, and the read tools — and who the
// host's people are, which only the host knows.
//
// **An engine nobody hosts serves one person**, so `PublicPeopleLayer` answers everything:
// every item at the top level, every frame, every subscription, every read, and nobody to
// share with. A host may provide its own implementation for an engine it starts, which should
// fail closed where it cannot say who sees an item — and a host must always provide one, since
// this default is wrong for more than one person. A host's `levels` reads who an item is
// shared with through `sharedLevel`.

import { Context, Effect, Layer } from "effect"
import * as Router from "@effect/platform/HttpRouter"
import type * as ServerRequest from "@effect/platform/HttpServerRequest"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import { BelowLevelDto } from "@orkestra/shared/dto/common"
import type { TrakAccessDto } from "@orkestra/shared/dto/trak"
import type { GoalId, Trak, TrakId, UserId } from "../workflow/domain/trak.js"
import type { StoreFailed, StoreUndecodable } from "../workflow/ports/store-errors.js"
import type { GoalStore } from "../workflow/ports/goal-store.js"
import type { Store } from "../workflow/ports/store.js"
import { type Root, rootOfItem } from "./drive.js"
import { pressedBy } from "./guard.js"

/** A trak or a goal, as the rule names it. */
export type Item = { readonly trak: TrakId } | { readonly goal: GoalId }

/** What a viewer may do to an item they see. */
export type Level = TrakAccessDto["level"]

/** The level a press needs: a chat `ask`, every other press `drive`, a share `owner`. */
export type Needed = Exclude<Level, "watch">

const RANK: Readonly<Record<Level, number>> = { watch: 0, ask: 1, drive: 2, owner: 3 }

/** Whether `held` reaches `needed`; nothing held reaches nothing. */
export const reaches = (held: Level | undefined, needed: Level): boolean =>
  held !== undefined && RANK[held] >= RANK[needed]

/** A person the host lists, by the id a share names and the two names only the host knows. */
export interface Person {
  readonly user: UserId
  readonly login: string
  readonly name: string
}

/** Which stream frames one subscriber receives. */
export interface Watching {
  readonly trak: (id: TrakId) => Effect.Effect<boolean, StoreFailed>
  /** A trak's `Appended` frame, answered from the trak it carries. */
  readonly appended: (id: TrakId, trak: Trak) => Effect.Effect<boolean, StoreFailed>
  readonly goal: (id: GoalId) => Effect.Effect<boolean, StoreFailed>
}

/**
 * Why a caller reads less than the whole project, as `trak/tool-result`'s `readsOnly` words
 * it beside a refusal or a list that left something out.
 */
export interface ReadsOnly {
  /**
   * The caller's owner, by login where the host gave one: the caller reads what its owner
   * sees on the host, items shared with the owner included. Absent where the host names no
   * owner, and the caller reads only itself.
   */
  readonly owner?: string
  /** Why the host could not be asked who its users are, where it could not. */
  readonly unasked?: string
}

/** What one read-tool caller may read. */
export interface Readable {
  readonly trak: (id: TrakId) => boolean
  readonly goal: (id: GoalId) => boolean
  /** `undefined` where the caller reads the whole project. */
  readonly readsOnly: ReadsOnly | undefined
}

export interface PeopleShape {
  /** What `viewer` may do with each item; `undefined` is unseen. */
  readonly levels: (
    viewer: UserId | undefined,
  ) => Effect.Effect<(item: Item) => Effect.Effect<Level | undefined, StoreFailed>>
  /** Which stream frames `viewer` receives. */
  readonly watching: (viewer: UserId | undefined) => Effect.Effect<Watching>
  /**
   * Every person the host lists in `viewer`'s org, the viewer among them: who a share may
   * name, and where a login or a display name is read. Empty on an engine that serves one
   * person, which is what draws no sharing anywhere.
   */
  readonly people: (viewer: UserId | undefined) => Effect.Effect<readonly Person[]>
  /** Which kept push subscriptions, by the user each names, a payload about `item` reaches. */
  readonly seers: (item: Item) => Effect.Effect<(user: UserId | undefined) => boolean, StoreFailed>
  /** What a read tool called from `caller` — a trak's turn or a goal's composer — may read. */
  readonly readable: (caller: Item) => Effect.Effect<Readable>
}

export class People extends Context.Tag("app/People")<People, PeopleShape>() {}

const everything: Readable = { trak: () => true, goal: () => true, readsOnly: undefined }

const atTop = Effect.succeed((_item: Item) => Effect.succeed<Level | undefined>("owner"))
const seen = Effect.succeed(true)

/** One person's engine: every item, frame, subscription and read, and nobody to share with. */
export const PublicPeopleLayer = Layer.succeed(People, {
  levels: () => atTop,
  watching: () => Effect.succeed({ trak: () => seen, appended: () => seen, goal: () => seen }),
  people: () => Effect.succeed([]),
  seers: () => Effect.succeed(() => true),
  readable: () => Effect.succeed(everything),
})

/**
 * The level `viewer` holds on an item by who its root is owned by and shared with: `owner`
 * for the root's owner, the share's level for a person shared in, and `undefined` for
 * anyone else. What a host's `levels` answers for the people it lets see an item at all.
 */
const levelInRoot = (viewer: UserId | undefined, root: Root): Level | undefined => {
  if (viewer === undefined) return undefined
  if (viewer === root.owner) return "owner"
  return root.shares.get(viewer)
}

/** `levelInRoot` for `item`, read off the logs of the root it sits under. */
export const sharedLevel = (
  viewer: UserId | undefined,
  item: Item,
): Effect.Effect<Level | undefined, StoreFailed | StoreUndecodable, Store | GoalStore> =>
  Effect.map(rootOfItem(item), (root) => levelInRoot(viewer, root))

/** `People.levels` for this request's viewer. */
export const levelsHere = Effect.flatMap(pressedBy, (viewer) =>
  Effect.flatMap(People, (people) => people.levels(viewer)),
)

/** The level this request's viewer holds on `item`, or `undefined` where they do not see it. */
export const levelHere = (item: Item) => Effect.flatMap(levelsHere, (of) => of(item))

/** `People.people` for this request's viewer. */
export const peopleHere = Effect.flatMap(pressedBy, (viewer) =>
  Effect.flatMap(People, (people) => people.people(viewer)),
)

/**
 * Whether this request's viewer is `owner` — the one person a trak's server requests are
 * shown to and answered by, since the sign-in they ask for is that person's own. Never
 * true where either side names nobody.
 */
export const ownsHere = (owner: UserId | undefined) =>
  Effect.map(pressedBy, (viewer) => owner !== undefined && viewer === owner)

/**
 * Every route under `prefix` — whose `:id` `item` names — answers an empty 404 to a viewer who
 * does not see that item, and runs as before for one who does. Where an implementation hides
 * a missing id as well, a missing item and someone else's answer alike, whatever the method or
 * body. A 403 would say the id exists, and the id is a trak's name. Applied with `Router.use`.
 */
export const hiddenUnseen =
  (prefix: string, item: (id: string) => Item) =>
  <E, R>(
    app: Effect.Effect<ServerResponse.HttpServerResponse, E, R>,
  ): Effect.Effect<
    ServerResponse.HttpServerResponse,
    E | StoreFailed,
    R | Router.RouteContext | ServerRequest.HttpServerRequest | People
  > =>
    Effect.gen(function* () {
      const { route, params } = yield* Router.RouteContext
      const id = params["id"]
      const under = route.path === prefix || route.path.startsWith(`${prefix}/`)
      if (!under || id === undefined) return yield* app
      if ((yield* levelHere(item(id))) === undefined) return ServerResponse.empty({ status: 404 })
      return yield* app
    })

/** A trak's or a goal's tool and MCP routes, and anything registered under them. */
const SESSION_ROUTE = /^\/api\/(?:traks|goals)\/:[^/]+\/(?:tools|mcp)(?:\/|$)/

/**
 * The routes only a turn's own session dials, refused with `403` to a request that names a
 * person, whatever they hold and the owner included: a call there runs a tool as the turn,
 * or reaches an MCP server with the owner's token. A session names nobody.
 *
 * Reads the pattern the router matched, never the request's path, which can be spelled
 * other ways (`target.ts`). Applied with `Router.use` outside `hiddenUnseen`, so the answer
 * reads no log and is the same for an item that does not exist.
 */
export const sessionOnly = <E, R>(
  app: Effect.Effect<ServerResponse.HttpServerResponse, E, R>,
): Effect.Effect<
  ServerResponse.HttpServerResponse,
  E,
  R | Router.RouteContext | ServerRequest.HttpServerRequest
> =>
  Effect.gen(function* () {
    const { route } = yield* Router.RouteContext
    if (!SESSION_ROUTE.test(route.path) || (yield* pressedBy) === undefined) return yield* app
    return ServerResponse.text("only a turn's own session may call this route", { status: 403 })
  })

/**
 * The level gate: the `403 BelowLevel` a press on `item` that needs `needed` is answered with
 * where this request's viewer holds less, and `undefined` where they hold enough. A chat
 * needs `ask`, every other press `drive`, and a share or the owner's own sign-in `owner` —
 * so asking is never approving. Asked after the item is known and before anything is
 * appended.
 */
export const needs = (item: Item, needed: Needed) =>
  Effect.flatMap(levelHere(item), (held) =>
    reaches(held, needed)
      ? Effect.succeed(undefined)
      : refuse403(BelowLevelDto.make({ needed, reason: belowReason(item, needed) })),
  )

const belowReason = (item: Item, needed: Needed): string => {
  const what = "trak" in item ? "trak" : "goal"
  switch (needed) {
    case "owner":
      return `Only this ${what}'s owner can do that.`
    case "drive":
      return `That takes drive on this ${what}: ask its owner to let you drive.`
    case "ask":
      return `Chatting takes ask on this ${what}: ask its owner to let you ask.`
  }
}

const refuse403 = (refusal: typeof BelowLevelDto.Type) =>
  ServerResponse.json(refusal, { status: 403, statusText: refusal._tag })
