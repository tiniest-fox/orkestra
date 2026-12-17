// What a trak's work did to the files. Answers with `@orkestra/shared/dto/changes`.

import { promisify } from "node:util"
import { gzip } from "node:zlib"
import { Effect } from "effect"
import type { ChangesDto } from "@orkestra/shared/dto/changes"
import * as Router from "@effect/platform/HttpRouter"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import * as ServerRequest from "@effect/platform/HttpServerRequest"
import { replayHistory } from "../../workflow/domain/replay.js"
import { Store } from "../../workflow/ports/store.js"
import { Vcs } from "../../vcs/ports/vcs.js"
import type { ChangeRange } from "../../vcs/index.js"
import { ChangesMemory } from "../changes-memory.js"
import {
  type ChangesAt,
  ChangesForm,
  countsOf,
  pathsOf,
  rangeFor,
  requestedAt,
  requestedForm,
  summaryOf,
} from "../changes.js"
import { toChangesDto } from "../dto.js"
import { pathId, reasonPhrase } from "./common.js"

/** `path` as the query string gave it: absent, once, or repeated. */
const pathsIn = (raw: string | readonly string[] | undefined): readonly string[] =>
  raw === undefined ? [] : typeof raw === "string" ? [raw] : raw

/**
 * One form of the slice. A generated file is collapsed in the slice that is kept, so one
 * named by path is read on its own, as it always was.
 */
const answerIn = (range: ChangeRange, at: ChangesAt, form: ChangesForm) =>
  Effect.gen(function* () {
    const memory = yield* ChangesMemory
    const whole = toChangesDto(at, yield* memory.slice(range, form._tag === "Paths"))
    return yield* ChangesForm.$match(form, {
      Whole: () => Effect.succeed(whole),
      Summary: () => Effect.succeed(summaryOf(whole)),
      Counts: () => Effect.succeed(countsOf(whole)),
      Paths: ({ paths }) => {
        const named = pathsOf(whole, paths)
        return Effect.map(
          Effect.forEach(named.files, (file) =>
            file.omitted === "generated"
              ? Effect.map(
                  Vcs.pipe(Effect.flatMap((vcs) => vcs.changes(range, file.path))),
                  (one) => toChangesDto(at, one).files,
                )
              : Effect.succeed([file]),
          ),
          (files): ChangesDto => ({ ...named, files: files.flat() }),
        )
      },
    })
  })

const gzipped = promisify(gzip)

/** Whether `accept-encoding` takes gzip — named, and not refused with `q=0`. */
const takesGzip = (accepted: string | undefined): boolean =>
  (accepted ?? "").split(",").some((part) => {
    const [name = "", ...rest] = part.split(";").map((piece) => piece.trim())
    return name === "gzip" && !rest.some((piece) => /^q=0(?:\.0*)?$/.test(piece))
  })

/** The answer as JSON, gzipped where the request accepts it. */
const sent = (answer: ChangesDto, accepted: string | undefined) =>
  Effect.gen(function* () {
    const text = JSON.stringify(answer)
    const headers = { vary: "accept-encoding" }
    if (!takesGzip(accepted)) {
      return ServerResponse.text(text, { contentType: "application/json", headers })
    }
    const body = yield* Effect.promise(() => gzipped(text))
    return ServerResponse.uint8Array(body, {
      contentType: "application/json",
      headers: { ...headers, "content-encoding": "gzip" },
    })
  })

/**
 * What the work did to the files, for one slice of it.
 *
 * **Free, and a `git` process or three per call** — which is why the slice is
 * named rather than implied. A committed slice never moves, so a caller fetches
 * it once; only the uncommitted one is worth asking twice.
 *
 * **Nothing to read is 200 with no files, and only a malformed `at` is a 400.**
 * A step that changed nothing, a trak that never got a checkout, an uncommitted
 * slice of a checkout that has been removed, a step of an archived trak whose
 * commits git has pruned — each is a fact about the work, and answering an error
 * would make an empty state look like a broken one. The last is `Vcs` asking git
 * for the objects before diffing them, never a failure caught on the way past. What the
 * 400 is for is a value this route does not accept at all, which its own UI
 * cannot produce.
 *
 * **Four forms of one answer**, `ChangesForm`'s: the slice whole; `view=summary`, every file's
 * counts and the first screen's lines; `view=counts`, no lines at all; and `path`, repeated,
 * the named files with their lines — how a card the summary deferred fills in, and how a
 * file `.gitattributes` marks `linguist-generated`, which every form sends collapsed, is
 * opened. `ChangesMemory` keeps the slice a summary was cut from, so its cards' requests
 * read no git of their own.
 *
 * **Gzipped when the request accepts it.** Each line is an object with repeated keys, so
 * the body is about twice the patch it came from and compresses to a fifth of that.
 */
const changesRoute = Router.get(
  "/api/traks/:id/changes",
  Effect.gen(function* () {
    const id = yield* pathId
    const params = yield* ServerRequest.ParsedSearchParams
    const asked = params["at"]
    const at = requestedAt(typeof asked === "string" ? asked : undefined)
    if (at === undefined) {
      return ServerResponse.empty({
        status: 400,
        statusText: "at must be all, uncommitted or a step",
      })
    }
    const view = params["view"]
    const form = requestedForm(typeof view === "string" ? view : undefined, pathsIn(params["path"]))
    if (form === undefined) {
      return ServerResponse.empty({
        status: 400,
        statusText: "view must be summary or counts, and not beside a path",
      })
    }

    const store = yield* Store
    const events = yield* store.events(id)
    if (events.length === 0) return ServerResponse.empty({ status: 404 })

    const range = rangeFor(replayHistory(id, events), events, at)
    const answer =
      range === undefined ? toChangesDto(at, { files: [] }) : yield* answerIn(range, at, form)
    const request = yield* ServerRequest.HttpServerRequest
    return yield* sent(answer, request.headers["accept-encoding"])
  }).pipe(
    Effect.catchTag("StoreUndecodable", (e) =>
      Effect.succeed(ServerResponse.empty({ status: 422, statusText: reasonPhrase(e.reason) })),
    ),
  ),
)

export const changeRoutes = Router.empty.pipe(changesRoute)
