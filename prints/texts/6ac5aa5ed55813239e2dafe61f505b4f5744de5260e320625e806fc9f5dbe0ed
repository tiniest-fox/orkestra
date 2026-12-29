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
 * **Clearing leaves a new marker, and no answer asked for before it is saved again.** A frame
 * still open holds the list in memory, or has asked for it, and would write it straight back.
 * `askedAs.ts` records the marker with each answer and compares it.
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
import type {
  DeployDto,
  ForgeListingDto,
  GoalDto,
  HostedProcessDto,
  HostGitDto,
  PersonDto,
  PullRequestSummaryDto,
  StopCauseDto,
  TrakStateDto,
  TrakSummaryDto,
} from "./types"

/** How old the engine's answer may be before its copy is deleted rather than drawn. */
export const COPY_MS = 24 * 60 * 60 * 1000

const NAME = "orkestra_trak_list"
/** The last clearing's marker, on the whole origin. It names no project and no person. */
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

/** An answer from later than now was stamped by a clock since set back, so its age is unknown. */
const fresh = (at: number, now: number): boolean => at <= now && now - at <= COPY_MS

/**
 * A state without what a command, a provider or a person said in it. **A field is emptied
 * rather than dropped where `failureWords` reads that it is there**: the row's label is
 * chosen by it.
 */
const quietState = (state: TrakStateDto): TrakStateDto => {
  if (state._tag === "Abandoning" || state._tag === "Abandoned") return { ...state, reason: "" }
  if (state._tag !== "Failed") return state
  const { runner, runnersOnly, carried, setup, github } = state
  return {
    ...state,
    error: "",
    runner: runner && { ...runner, said: "", file: "", verb: "", stderr: "" },
    runnersOnly: runnersOnly === undefined ? undefined : "",
    carried: carried === undefined ? undefined : "",
    setup: setup === undefined ? undefined : "",
    github: github && { ...github, ref: "", lines: [] },
  }
}

const quietStop = (stopped: StopCauseDto): StopCauseDto => {
  switch (stopped._tag) {
    case "Refused":
      return { _tag: "Refused", why: "" }
    case "Checks":
      return { ...stopped, failed: [] }
    case "Conflict":
    case "Blocked":
      return stopped
  }
}

const quietDeploy = (deploy: DeployDto): DeployDto =>
  deploy.answer === "none" ? deploy : { answer: deploy.answer, text: "", at: deploy.at }

const quietRow = (trak: TrakSummaryDto): TrakSummaryDto => {
  const { autoMerge, deploy, preparing, seam } = trak
  return {
    ...trak,
    // Drawn where there is no title, and a piece's card takes its word from it.
    description: trak.title === undefined || trak.parent !== undefined ? trak.description : "",
    activity: undefined,
    envelope: undefined,
    worktreePath: undefined,
    state: quietState(trak.state),
    autoMerge: autoMerge && {
      ...autoMerge,
      stopped: autoMerge.stopped && quietStop(autoMerge.stopped),
    },
    deploy: deploy && quietDeploy(deploy),
    preparing:
      preparing !== undefined && "runner" in preparing
        ? { ...preparing, runner: undefined }
        : preparing,
    seam: seam && { ...seam, lastError: seam.lastError && { ...seam.lastError, said: "" } },
  }
}

const quietGoal = (goal: GoalDto): GoalDto => ({
  ...goal,
  // Whether there is a file is what tells *Drafting* from *Composing*.
  file: goal.file === undefined ? undefined : "",
  asked: goal.line === undefined ? goal.asked : undefined,
  finished: undefined,
  from: undefined,
  done: undefined,
  draft: undefined,
  escalation: undefined,
  action: undefined,
  parent: goal.parent && { ...goal.parent, title: "" },
  state:
    goal.state._tag === "Failed" || goal.state._tag === "Dropped"
      ? { ...goal.state, reason: "" }
      : goal.state,
  plan: [],
  subgoalPlan: goal.subgoalPlan.map(({ title }) => ({ title, line: "", finished: "" })),
  traks: goal.traks.map((trak) => ({ ...trak, title: "" })),
  pull: goal.pull && { ...goal.pull, url: "" },
  messages: [],
})

const quietPull = (pull: PullRequestSummaryDto): PullRequestSummaryDto => ({
  ...pull,
  title: "",
  url: "",
})

const quietForge = (forge: ForgeListingDto): ForgeListingDto => {
  switch (forge._tag) {
    case "ForgeUnavailable":
      return { ...forge, why: "" }
    case "NoOrigin":
      return forge
    case "PullRequests":
      return {
        ...forge,
        entries: forge.entries.map((e) => ({ ...e, pull: e.pull && quietPull(e.pull) })),
      }
  }
}

/** GitHub's `ref` stays: the bar's mark is titled by it. */
const quietGit = (git: HostGitDto): HostGitDto => ({
  ...git,
  failure: git.failure && {
    ...git.failure,
    message: "",
    github: git.failure.github && { ...git.failure.github, lines: [] },
  },
})

const quietProcess = (process: HostedProcessDto): HostedProcessDto => ({
  ...process,
  description: "",
  log: "",
  state: process.state._tag === "DidNotComeUp" ? { ...process.state, reason: "" } : process.state,
})

const quietPeople = (people: readonly PersonDto[] | undefined): readonly PersonDto[] | undefined =>
  people?.map((person) => ({ ...person, name: "" }))

/**
 * What may be written down: the copy with every free text the trak list does not draw taken
 * out. Any of it can hold a file's text, a script's output or a person's words. **A free-text
 * field that joins one of these answers is emptied here, unless the list draws it.**
 */
const withoutUndrawnText = (copy: TrakListCopy): TrakListCopy => ({
  ...copy,
  list: {
    ...copy.list,
    traks: copy.list.traks.map(quietRow),
    people: quietPeople(copy.list.people),
  },
  goals: copy.goals && {
    ...copy.goals,
    // The page draws no dismissed goal.
    goals: copy.goals.goals.filter((goal) => !goal.dismissed).map(quietGoal),
    people: quietPeople(copy.goals.people),
  },
  agents: copy.agents.map((agent) => ({ ...agent, description: "" })),
  forge: copy.forge && quietForge(copy.forge),
  pulls: copy.pulls.map((said) => ({ ...said, pull: said.pull && quietPull(said.pull) })),
  git: copy.git && quietGit(copy.git),
  processes: copy.processes?.map(quietProcess),
})

/**
 * Keep what the project under `base` drew its list from, for `person`. `at` is when the engine
 * answered with the list. **The caller has checked that the answers are `person`'s and from
 * after the last clearing** — `isAskedFor`.
 */
export const saveTrakListCopy = (
  base: string,
  person: string,
  at: number,
  copy: TrakListCopy,
): void => {
  quietly(() => {
    window.localStorage.setItem(
      keyOf(base),
      encodeStored({ person, at, version: VERSION, copy: withoutUndrawnText(copy) }),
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

/**
 * What the last clearing left, and `undefined` before any. A new value each time, compared
 * by equality alone: a time would let a clock set back pass an answer from before it.
 */
export const clearingMarker = (): string | undefined =>
  quietly(() => window.localStorage.getItem(CLEARED)) ?? undefined

/** Told when this document clears every copy: `storage` events reach only the others. */
const clearings = new Set<() => void>()

/**
 * Call `onGone` once the copy under `base` may no longer be drawn: it was deleted, here or by
 * another document, or it reached a day old. For a page that draws one for as long as an
 * engine takes. Returns the unsubscribe.
 */
export const watchTrakListCopy = (base: string, onGone: () => void): (() => void) => {
  const key = keyOf(base)
  const onStorage = (event: StorageEvent): void => {
    // A null key is the whole storage cleared. A new copy is no reason to redraw.
    if (event.key === null || (event.key === key && event.newValue === null)) onGone()
  }
  const stamp = decodeStamp(quietly(() => window.localStorage.getItem(key)))
  const lapse =
    stamp._tag === "Right"
      ? window.setTimeout(onGone, stamp.right.at + COPY_MS - Date.now() + 1)
      : undefined
  window.addEventListener("storage", onStorage)
  clearings.add(onGone)
  return () => {
    window.clearTimeout(lapse)
    window.removeEventListener("storage", onStorage)
    clearings.delete(onGone)
  }
}

/** `getRandomValues`, because `randomUUID` is missing on a page served over plain http. */
const markCleared = (): void => {
  quietly(() => {
    window.localStorage.setItem(CLEARED, crypto.getRandomValues(new Uint32Array(4)).join("-"))
  })
}

/** Delete this page's own copy: its session was refused. */
export const forgetTrakListCopy = (base: string): void => {
  drop(keyOf(base))
  markCleared()
}

/**
 * Delete every remembered trak list, for every project on this origin. **A host's client
 * calls it when a person signs out, once the sign-out has been answered**: a project's frame
 * may save again whatever it asks its engine for after this.
 */
export const clearTrakListCopies = (): void => {
  for (const { key } of copies()) drop(key)
  markCleared()
  for (const gone of clearings) gone()
}
