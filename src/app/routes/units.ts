// A checkout's units — what a shim asks for when a command calls one of a unit's
// triggers. No custody and no event of its own: a unit never moves a trak, so asking for
// one is not a drive. Reached with the trak's token, as the tool routes are, since the
// caller is a command the trak's own work runs, in its checkout or its sandbox.

import { Effect, Option } from "effect"
import * as Router from "@effect/platform/HttpRouter"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import { Units } from "../../workflow/ports/units.js"
import { pathId } from "./common.js"

/**
 * Put the unit `:name`, and what it needs, at the front of the checkout's queue — 202 once
 * its status file says so, which is what the shim waits on next. Spends nothing: it runs a
 * script the checkout declares.
 *
 * 404 a unit nobody declares, or a trak whose checkout this engine has not prepared, which
 * the next work there does; the shim waits either way.
 */
const requestRoute = Router.post(
  "/api/traks/:id/units/:name",
  Effect.gen(function* () {
    const id = yield* pathId
    const name = (yield* Router.params)["name"] ?? ""
    const units = yield* Effect.serviceOption(Units)
    if (Option.isNone(units)) return ServerResponse.empty({ status: 404 })
    const asked = yield* units.value.request(id, name)
    if (asked === "queued") return ServerResponse.empty({ status: 202 })
    return ServerResponse.empty({
      status: 404,
      statusText:
        asked === "unknown"
          ? `no unit \`${name}\` is declared`
          : "this engine has not prepared the trak's checkout yet",
    })
  }),
)

export const unitRoutes = Router.empty.pipe(requestRoute)
