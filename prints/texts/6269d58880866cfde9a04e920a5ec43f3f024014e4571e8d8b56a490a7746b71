// logic: one `.orkestra/jobs/*.sh` file -> one Job.
//
// The check parser's four steps over the same comment block, with its own keys: what a job
// declares is the executables that wait for it, whether it starts with the checkout, what
// it needs first and how long it may take. Whether the names in `needs:` exist is the
// library's to say, since they may name a process or a tool.

import { Either, Schema } from "effect"
import type { LoadFailed } from "../types/errors.js"
import { DEFAULT_JOB_TIMEOUT_SECONDS, type Job } from "../types/job.js"
import { decodeOr, invalid, splitCommentFrontmatter } from "./frontmatter.js"
import { badTrigger, PLACE_RULE, PlaceKey, placed } from "./unit-keys.js"

/** One name across jobs, processes and tools, and a directory under `.orkestra/.units/`. */
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const Frontmatter = Schema.Struct({
  description: Schema.String,
  triggers: Schema.optional(Schema.Array(Schema.String)),
  warm: Schema.optional(Schema.Boolean),
  priority: Schema.optional(Schema.Boolean),
  needs: Schema.optional(Schema.Array(Schema.String)),
  timeout_seconds: Schema.optional(Schema.Positive),
  place: PlaceKey,
})

const ALLOWED: readonly string[] = [
  "description",
  "triggers",
  "warm",
  "priority",
  "needs",
  "timeout_seconds",
  "place",
]

const REJECTED: Record<string, string> = {
  ready_seconds:
    "a job is ready when it exits 0, so there is no port to wait for. `timeout_seconds:` is how long it may run.",
  asked_every_seconds:
    "that is how often a condition is asked. A job runs once in a checkout, and passing is the end of it.",
  start:
    "a job starts with the checkout under `warm: true`, and otherwise on the first call of one of its `triggers:`.",
}

export const parseJob = (
  shown: string,
  name: string,
  path: string,
  text: string,
): Either.Either<Job, LoadFailed> =>
  Either.gen(function* () {
    if (!KEBAB.test(name)) {
      return yield* invalid<never>(
        shown,
        `\`${name}\` cannot be a job name — another unit's \`needs:\` names it by its filename, so use lowercase-kebab (db-prepare.sh).`,
      )
    }
    const split = yield* splitCommentFrontmatter(shown, text, ALLOWED, REJECTED)
    const fields = yield* decodeOr(
      shown,
      Frontmatter,
      split.fields,
      `frontmatter needs \`description:\`; \`triggers:\` and \`needs:\` must be lists of names, \`warm:\` and \`priority:\` true or false, \`timeout_seconds:\` a positive number, and ${PLACE_RULE}.`,
    )
    const triggers = fields.triggers ?? []
    const bad = badTrigger(triggers)
    if (bad !== undefined) return yield* invalid<never>(shown, bad)
    if (split.body === "") {
      return yield* invalid<never>(
        shown,
        "no script after the frontmatter — a job has to run something.",
      )
    }
    return {
      name,
      description: fields.description.trim(),
      triggers,
      warm: fields.warm ?? true,
      priority: fields.priority ?? false,
      needs: fields.needs ?? [],
      timeoutSeconds: fields.timeout_seconds ?? DEFAULT_JOB_TIMEOUT_SECONDS,
      ...placed(fields.place),
      path,
    }
  })
