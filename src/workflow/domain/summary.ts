// What the engine keeps of an archived trak so that a start need not read its log.
//
// **Derived, and never the authority: the log is.** A summary says how many events the log
// it was made from held and the format it was made in. A reader uses it only where the log
// is still that long and the format is this build's, and reads the log everywhere else. So
// an append never has to update the summary with it, and a summary left behind by a crash or
// by an older release is ignored rather than wrong.

import { Schema } from "effect"
import { Owed, owedPutAway } from "./owed.js"
import { archived, GoalId, ShareLevel, type Trak, TrakId, UserId } from "./trak.js"

/**
 * The format this build makes summaries in. **Raise it whenever the same log would give a
 * different summary** — a field here or on `Owed`, or a change to replay or to anything
 * `summaryOf` calls. Without that, a store keeps answering from what an older build worked
 * out, its owner and shares included, which can show a trak to the wrong person.
 * `summary.test.ts` fails where its fixed logs' summaries change and this does not.
 */
export const SUMMARY_FORMAT = 1

const ArchivedFacts = Schema.Struct({
  /** The title a list row draws: the plan's, or the request where there is no plan. */
  title: Schema.String,
  /** Whether it has no parent trak — the ones a list's archived count is of. */
  parentless: Schema.Boolean,
  owed: Owed,
  owner: Schema.optional(UserId),
  /** As its own log has them. A child's and a goal's trak's are read off their root instead. */
  shares: Schema.ReadonlyMap({ key: UserId, value: ShareLevel }),
  /** The first link up, as `rootOfItem` climbs: its goal, else its parent. Absent on a root. */
  above: Schema.optional(
    Schema.Union(Schema.Struct({ goal: GoalId }), Schema.Struct({ trak: TrakId })),
  ),
})
/** What is known of an archived trak with its log shut. */
export type ArchivedFacts = Schema.Schema.Type<typeof ArchivedFacts>

/** What is saved of one archived trak: its facts, and what they were made from. */
export const TrakSummary = Schema.Struct({
  /** The `SUMMARY_FORMAT` of the build that made it. */
  format: Schema.Int,
  /** How many events the log it was made from held. */
  events: Schema.Int.pipe(Schema.positive()),
  ...ArchivedFacts.fields,
})
export type TrakSummary = Schema.Schema.Type<typeof TrakSummary>

const aboveOf = (trak: Trak): Pick<ArchivedFacts, "above"> => {
  if (trak.goal !== undefined) return { above: { goal: trak.goal } }
  return trak.parent === undefined ? {} : { above: { trak: trak.parent.id } }
}

/**
 * The facts of `trak` — `undefined` for one that is not archived. Asked of the replayed state,
 * never of the log's last event: an ending is not the last event on a log, and a later event
 * can have moved the trak past it.
 */
export const archivedFacts = (trak: Trak): ArchivedFacts | undefined =>
  archived(trak.state)
    ? {
        title: trak.plan?.title ?? trak.description,
        parentless: trak.parent === undefined,
        owed: owedPutAway(trak),
        ...(trak.owner === undefined ? {} : { owner: trak.owner }),
        shares: trak.shares,
        ...aboveOf(trak),
      }
    : undefined

/** The summary of `trak`, replayed from a log of `events` events — `undefined` as its facts are. */
export const summaryOf = (trak: Trak, events: number): TrakSummary | undefined => {
  const facts = archivedFacts(trak)
  return facts === undefined ? undefined : { format: SUMMARY_FORMAT, events, ...facts }
}

/** A summary as the text a store keeps, and back. */
export const encodeSummary = Schema.encode(Schema.parseJson(TrakSummary))
/** `None` for text that is no summary this build can read, which a store treats as missing. */
export const decodeSummary = Schema.decodeUnknownOption(Schema.parseJson(TrakSummary))
