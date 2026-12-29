// Whether the engine is at rest, which only the host asks before it stops one nobody uses.
// Answers with `RestDto` in `@orkestra/shared/dto/host-engine`. Apart from `routes/host.ts`
// because the report reads the stores and everything that drives a trak or a goal, and that
// group is served by assemblies that hold none of them.

import { Effect } from "effect"
import * as Router from "@effect/platform/HttpRouter"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import { pressedBy } from "../guard.js"
import { restReport } from "../rest-report.js"

/**
 * What holds the engine awake, whether it waits on GitHub, and when it is next due — see
 * `RestDto`. **Refused where the request names who pressed**, as `POST /api/push/notify` is:
 * the host asks it itself, with the bearer and no user. A store that cannot be read is a 500,
 * never an answer.
 */
const restRoute = Router.get(
  "/api/rest",
  Effect.gen(function* () {
    if ((yield* pressedBy) !== undefined) {
      return ServerResponse.text("only the host asks whether the engine is at rest", {
        status: 403,
      })
    }
    return yield* ServerResponse.json(yield* restReport)
  }),
)

export const restRoutes = Router.empty.pipe(restRoute)
