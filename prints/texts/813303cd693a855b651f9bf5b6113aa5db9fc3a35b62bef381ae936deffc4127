/**
 * The seam to the remembered trak lists: what each project's list was last drawn from, kept
 * in this origin's `localStorage` so that a host's rail page can draw it while the
 * project's engine is starting.
 *
 * **Two documents share it.** A project's own client saves its copy, under its page's
 * prefix, and the host's page reads and deletes any project's. The client that wrote a copy
 * can be older or newer than the page that reads it, so a copy is decoded like an answer off
 * the wire, and one that does not decode counts as no copy.
 *
 * **A copy is good for a day, and for one person.** `at` is when the engine last answered
 * with the list, never when the copy was written, and `person` is the host's id for who was
 * signed in. The two are decoded apart from the rest, so a page can delete another person's
 * copy, or an old one, that a newer build wrote and it cannot otherwise read.
 *
 * **Clearing leaves a stamp, and no answer from before it is saved again.** A frame still
 * open holds the list in memory, and would write it straight back.
 *
 * Kept out of the persisted query cache, whose one-hour limit is over its whole store —
 * `forgeMemory.ts`. Every read, write and delete ignores a storage that throws: a full
 * quota or a browser that refuses storage leaves the page with no copy, which it can draw.
 */

import { Schema } from "effect"
import { AgentDto as AgentSchema } from "@orkestra/shared/dto/fleet"
import {
  ForgeListingDto as ForgeListingSchema,
  PullRequestSummaryDto as PullRequestSummarySchema,
} from "@orkestra/shared/dto/forge"
import { HostGitDto as HostGitSchema } from "@orkestra/shared/dto/git"
import { GoalListDto as GoalListSchema } from "@orkestra/shared/dto/goals"
import {
  HostedProcessDto as HostedProcessSchema,
  TrakListDto as TrakListSchema,
} from "@orkestra/shared/dto/trak"
import { CliUsageDto as CliUsageSchema } from "@orkestra/shared/dto/usage"
import { storageKey } from "../base"
import type { TrakSummaryDto } from "./types"

/** How old the engine's answer may be before its copy is deleted rather than drawn. */
export const COPY_MS = 24 * 60 * 60 * 1000

const NAME = "orkestra_trak_list"
/** When the copies were last cleared, on the whole origin. It names no project and no person. */
const CLEARED = "orkestra_trak_list_cleared"

/** Raised when a copy keeps its shape and changes its meaning, which decoding cannot see. */
const VERSION = 1

/** Whose copy it is and how old: read by every build, so **these two never change shape**. */
const Stamp = Schema.Struct({ person: Schema.String, at: Schema.Number })

/** What the trak list was drawn from. An answer that had not arrived is absent. */
const TrakListCopySchema = Schema.Struct({
  list: TrakListSchema,
  goals: Schema.optional(GoalListSchema),
  agents: Schema.Array(AgentSchema),
  forge: Schema.optional(ForgeListingSchema),
  /** `useForgeMemory`'s map, as entries. */
  pulls: Schema.Array(
    Schema.Struct({
      branch: Schema.String,
      pull: Schema.optional(PullRequestSummarySchema),
      at: Schema.Number,
    }),
  ),
  /** Each row's uncommitted file count, by trak id. */
  files: Schema.Array(Schema.Tuple(Schema.String, Schema.Number)),
  git: Schema.optional(HostGitSchema),
  usage: Schema.optional(Schema.Array(CliUsageSchema)),
  processes: Schema.optional(Schema.Array(HostedProcessSchema)),
})
export type TrakListCopy = typeof TrakListCopySchema.Type

const Stored = Schema.Struct({
  ...Stamp.fields,
  version: Schema.Literal(VERSION),
  copy: TrakListCopySchema,
})

const decodeStamp = Schema.decodeUnknownEither(Schema.parseJson(Stamp))
const decodeStored = Schema.decodeUnknownEither(Schema.parseJson(Stored))
const encodeStored = Schema.encodeSync(Schema.parseJson(Stored))

/** `base` is a project's prefix, `/p/x/`, as `basePath` and `frameBase` give it. */
const keyOf = (base: string): string => storageKey(NAME, new URL(base, document.baseURI).href)

/** The prefix a key is kept under, or `undefined` for a key that is no copy. */
const baseOf = (key: string): string | undefined => {
  if (key === NAME) return "/"
  return key.startsWith("/") && key.endsWith(`/${NAME}`) ? key.slice(0, -NAME.length) : undefined
}

const quietly = <A>(act: () => A): A | undefined => {
  try {
    return act()
  } catch {
    return undefined
  }
}

const drop = (key: string): void => {
  quietly(() => window.localStorage.removeItem(key))
}

/** Every copy on this origin, by key, with the project prefix it is kept under. */
const copies = (): readonly { readonly key: string; readonly base: string }[] =>
  (quietly(() => Object.keys(window.localStorage)) ?? []).flatMap((key) => {
    const base = baseOf(key)
    return base === undefined ? [] : [{ key, base }]
  })

/** Either way, because a clock set back would otherwise keep a copy past its day. */
const fresh = (at: number, now: number): boolean => Math.abs(now - at) <= COPY_MS

/** The row without what its running turn or its setup script printed. */
const quietRow = (trak: TrakSummaryDto): TrakSummaryDto => ({
  ...trak,
  activity: undefined,
  envelope: undefined,
  state:
    trak.state._tag === "Failed"
      ? { ...trak.state, setup: undefined, runner: undefined }
      : trak.state,
})

/**
 * What may be written down: the copy with no transcript, no output and no chat in it. The
 * list draws none of these once nothing runs, and each can hold a file's text.
 */
const withoutOutput = (copy: TrakListCopy): TrakListCopy => ({
  ...copy,
  list: { ...copy.list, traks: copy.list.traks.map(quietRow) },
  goals:
    copy.goals === undefined
      ? undefined
      : { ...copy.goals, goals: copy.goals.goals.map((goal) => ({ ...goal, messages: [] })) },
  processes: copy.processes?.map((process) => ({ ...process, log: "" })),
})

/**
 * Keep what the project under `base` drew its list from, for `person`. `at` is when the
 * engine answered with the list; an answer from before the last clearing is not kept.
 */
export const saveTrakListCopy = (
  base: string,
  person: string,
  at: number,
  copy: TrakListCopy,
): void => {
  quietly(() => {
    if (at <= Number(window.localStorage.getItem(CLEARED) ?? 0)) return
    window.localStorage.setItem(
      keyOf(base),
      encodeStored({ person, at, version: VERSION, copy: withoutOutput(copy) }),
    )
  })
}

/**
 * The project's copy, where it is `person`'s, under a day old and readable. One that is old
 * or somebody else's is deleted; with `person` unknown there is nothing to draw.
 */
export const readTrakListCopy = (
  base: string,
  person: string | undefined,
  now: number,
): TrakListCopy | undefined => {
  if (person === undefined) return undefined
  const key = keyOf(base)
  const stored = quietly(() => window.localStorage.getItem(key)) ?? undefined
  if (stored === undefined) return undefined
  const stamp = decodeStamp(stored)
  if (stamp._tag === "Left" || stamp.right.person !== person || !fresh(stamp.right.at, now)) {
    drop(key)
    return undefined
  }
  const read = decodeStored(stored)
  return read._tag === "Right" ? read.right.copy : undefined
}

/**
 * Delete every copy on this origin that is over a day old, that names no person, that is not
 * `person`'s where the person is known, or whose project is not in `kept` where that is given.
 */
export const sweepTrakListCopies = (
  person: string | undefined,
  now: number,
  kept?: ReadonlySet<string>,
): void => {
  for (const { key, base } of copies()) {
    const stamp = decodeStamp(quietly(() => window.localStorage.getItem(key)))
    const keep =
      stamp._tag === "Right" &&
      fresh(stamp.right.at, now) &&
      (person === undefined || stamp.right.person === person) &&
      (kept === undefined || kept.has(base))
    if (!keep) drop(key)
  }
}

const stampCleared = (): void => {
  quietly(() => window.localStorage.setItem(CLEARED, String(Date.now())))
}

/** Delete this page's own copy: its session was refused. */
export const forgetTrakListCopy = (base: string): void => {
  drop(keyOf(base))
  stampCleared()
}

/**
 * Delete every remembered trak list, for every project on this origin. **A host's client
 * calls it when a person signs out, once the sign-out has been answered**: a project's frame
 * may save again whatever its engine answers after this.
 */
export const clearTrakListCopies = (): void => {
  for (const { key } of copies()) drop(key)
  stampCleared()
}
