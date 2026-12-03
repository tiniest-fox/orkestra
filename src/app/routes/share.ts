// Sharing a root trak or a root goal: the owner lets a person the host lists in at watch, ask
// or drive, changes their level, or takes them out — a `ShareChanged` or `GoalShareChanged`
// on the root's log — and a goal's access answer, the trak's being in `trak.ts`. Takes
// `ShareRequestDto` and answers `TrakAccessDto` from `@orkestra/shared/dto/trak`.

import { Effect } from "effect"
import * as Router from "@effect/platform/HttpRouter"
import * as ServerRequest from "@effect/platform/HttpServerRequest"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import { AtRestDto, ShareRefusedDto } from "@orkestra/shared/dto/common"
import { ShareRequestDto } from "@orkestra/shared/dto/trak"
import { Events } from "../../workflow/domain/event.js"
import { goalAtRest, GoalEvents } from "../../workflow/domain/goal.js"
import { GoalId, type ShareTo, UserId } from "../../workflow/domain/trak.js"
import { GoalStore } from "../../workflow/ports/goal-store.js"
import { Locks } from "../../workflow/ports/locks.js"
import { Store } from "../../workflow/ports/store.js"
import { appendSetting, type Root, rootOfItem } from "../drive.js"
import { goalOf } from "../goal-drives.js"
import { goalGate } from "../goals.js"
import { type Item, needs, peopleHere } from "../people.js"
import { accessFor, isOwnRoot } from "../sharing.js"
import { pathId, reasonPhrase, refuse } from "./common.js"

const goalPath = Effect.gen(function* () {
  const raw = (yield* Router.params)["id"]
  if (raw === undefined) return yield* Effect.fail(ServerResponse.empty({ status: 400 }))
  return GoalId.make(raw)
})

/**
 * Why the owner's share request on `item` cannot be taken, or `undefined` where it can: the
 * item is not a root — the reason names the root, where sharing happens — or the request names
 * the owner, or a person the host does not list.
 */
const shareRefusal = (item: Item, root: Root, user: UserId) =>
  Effect.gen(function* () {
    if (!isOwnRoot(item, root)) {
      return "trak" in root.item
        ? `Only the root trak is shared: share ${root.item.trak}, and this trak takes its people.`
        : `This is shared from its goal: share goal ${root.item.goal}, and everything under it takes its people.`
    }
    if (user === root.owner) return "The owner is always in; they cannot be shared with."
    const listed = yield* peopleHere
    if (!listed.some((p) => p.user === user)) {
      return `Nobody the host lists is ${user}: only a member of the org can be let in.`
    }
    return undefined
  })

/**
 * The checks in front of a share, in order: the owner alone shares — a `403 BelowLevel` —
 * then `shareRefusal`'s `422 ShareRefused`. `undefined` where the share may be appended.
 */
const shareChecks = (item: Item, user: UserId) =>
  Effect.gen(function* () {
    const below = yield* needs(item, "owner")
    if (below !== undefined) return below
    const reason = yield* shareRefusal(item, yield* rootOfItem(item), user)
    return reason === undefined ? undefined : yield* refuse(422, ShareRefusedDto.make({ reason }))
  })

/** The request's person and level. A blank id is the body's own 400. */
const requested = Effect.map(ServerRequest.schemaBodyJson(ShareRequestDto), (body) => ({
  user: UserId.make(body.user),
  to: body.to satisfies ShareTo,
}))

/**
 * Let a person into this root trak at a level, change it, or take them out with `none`.
 * **Spends nothing** and interrupts nothing: the event moves no state, and every child takes
 * the root's people on its next read.
 *
 * 404 unknown id · 400 no user · 403 not the owner · 422 not a root, the owner, or a person
 * the host does not list.
 */
const shareTrakRoute = Router.post(
  "/api/traks/:id/share",
  Effect.gen(function* () {
    const id = yield* pathId
    const { user, to } = yield* requested
    if ((yield* (yield* Store).events(id)).length === 0) {
      return ServerResponse.empty({ status: 404 })
    }
    const refused = yield* shareChecks({ trak: id }, user)
    if (refused !== undefined) return refused
    return yield* appendSetting(id, Events.shareChanged(user, to))
  }).pipe(
    Effect.catchTag("StoreUndecodable", (e) =>
      Effect.succeed(ServerResponse.empty({ status: 422, statusText: reasonPhrase(e.reason) })),
    ),
  ),
)

/**
 * The same on a root goal: every trak and sub-goal under it takes its people. 409 for a goal
 * at rest, as every other press on one answers.
 */
const shareGoalRoute = Router.post(
  "/api/goals/:id/share",
  Effect.gen(function* () {
    const id = yield* goalPath
    const { user, to } = yield* requested
    if ((yield* goalOf(yield* GoalStore, id)) === undefined) {
      return ServerResponse.empty({ status: 404 })
    }
    const refused = yield* shareChecks({ goal: id }, user)
    if (refused !== undefined) return refused
    const outcome = yield* (yield* Locks).withGoal(id)(
      Effect.gen(function* () {
        const goal = yield* goalOf(yield* GoalStore, id)
        if (goal === undefined) return "missing" as const
        if (goalAtRest(goal.state)) return "rest" as const
        yield* (yield* GoalStore).append(id, [GoalEvents.shareChanged(user, to)], {
          after: goal.logged,
        })
        return "shared" as const
      }),
    )
    if (outcome === "missing") return ServerResponse.empty({ status: 404 })
    if (outcome === "rest") return yield* refuse(409, AtRestDto.make({}))
    return ServerResponse.empty({ status: 204 })
  }).pipe(
    Effect.catchTag("StoreUndecodable", (e) =>
      Effect.succeed(ServerResponse.empty({ status: 422, statusText: reasonPhrase(e.reason) })),
    ),
  ),
)

/** What the viewer may do to this goal and who else is in it — the trak route's answer. */
const goalAccessRoute = Router.get(
  "/api/goals/:id/access",
  Effect.gen(function* () {
    const id = yield* goalPath
    if ((yield* goalOf(yield* GoalStore, id)) === undefined) {
      return ServerResponse.empty({ status: 404 })
    }
    const access = yield* accessFor({ goal: id })
    if (access === undefined) return ServerResponse.empty({ status: 404 })
    return yield* ServerResponse.json(access)
  }).pipe(
    Effect.catchTag("StoreUndecodable", (e) =>
      Effect.succeed(ServerResponse.empty({ status: 422, statusText: reasonPhrase(e.reason) })),
    ),
  ),
)

export const shareRoutes = Router.empty.pipe(shareTrakRoute)

/** Under `/api/goals/:id`, so behind the goal gate, which this router applies itself. */
export const goalShareRoutes = Router.empty
  .pipe(shareGoalRoute, goalAccessRoute)
  .pipe(Router.use(goalGate))
