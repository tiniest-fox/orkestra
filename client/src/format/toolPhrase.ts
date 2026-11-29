/**
 * How a run of calls names itself.
 *
 * A decision about the *call* rather than about the row, which is why it is here rather
 * than inline: a group and a single call have to agree about what a `Bash` is for, and
 * two switches drift.
 *
 * **Every word a row says about a call is in this file**, including the punctuation joining
 * two of them, except the verbs and subjects `shellVerbs` reads from a shell command — a run holds
 * several kinds now, and a caller assembling the sentence from parts would be a second place
 * deciding how one reads. Which end of a
 * detail is worth keeping is the one call-shaped decision that is not: `keepsTail` lives
 * in `format/activity`, because `ToolCall` reads it too.
 *
 * **Two surfaces phrase a run with it**: the drawer's group row, and the trak row's
 * activity line through `latestActivity`. A third phrases one shell call still running:
 * `RunningCall`, through `phraseForRunning`.
 */

import type { ToolEntryDto } from "../api/types"
import { alternativesOf, looksLikeFile, shellVerbs } from "./shellVerb"

type Kind = ToolEntryDto["kind"]

/**
 * The verb phrase for each kind, so a run reads as a sentence.
 *
 * `Bash` is the fallback only: a shell call whose command names its effects takes the verbs
 * `shellVerbs` gives it, and the same verb as the dedicated tool — a `cat` and a `Read` are
 * one `read`. An MCP call whose server is unknown is one more `called tools`, beside the
 * unclassified ones; one whose server is known is `MCP_PHRASE`.
 */
const PHRASE: Record<Kind, string> = {
  Bash: "ran commands",
  Read: "read",
  Edit: "edited",
  Write: "wrote",
  Grep: "searched",
  Glob: "searched",
  WebSearch: "searched the web",
  WebFetch: "fetched pages",
  Todo: "updated the plan",
  Task: "delegated",
  Mcp: "called tools",
  Other: "called tools",
}

/**
 * The verbs that can carry a detail, strongest first. **What changed the work outranks
 * what looked at it**, so a run that searched and then edited names the file it edited.
 * A verb not here — `waited`, `delegated` — never carries one.
 */
const RANK: readonly string[] = [
  "edited",
  "wrote",
  "deleted",
  "moved",
  "formatted",
  "committed",
  "tested",
  "checked",
  "took screenshots",
  "searched",
  "reviewed changes",
  "called endpoints",
  "called MCP servers",
  "listed",
  "read",
]

/** How many verbs of a row carry a detail; the rest stay bare. */
const DETAILED = 2

/** Patterns and endpoints are cut to this many characters, so one cannot fill the row. */
const SUBJECT_CAP = 24

/** The verbs whose subjects are file paths, named by the file alone. */
const FILE_VERBS: ReadonlySet<string> = new Set([
  "edited",
  "wrote",
  "deleted",
  "moved",
  "formatted",
  "tested",
  "read",
])

/** The verbs whose subjects are cut at `SUBJECT_CAP`. */
const CAPPED_VERBS: ReadonlySet<string> = new Set([
  "searched",
  "called endpoints",
  "called MCP servers",
])

/** How a verb reads in front of its detail, where that is not the verb itself. */
const LEAD: Readonly<Record<string, string>> = {
  "took screenshots": "took screenshots of",
  "reviewed changes": "reviewed",
  "called endpoints": "called",
  "called MCP servers": "called",
}

/**
 * An MCP call whose server is known: `Called linear +1`, bare `called MCP servers`. Its own
 * phrase rather than `called tools`, so a `Skill` call beside it, which names no server,
 * does not leave the MCP call bare too.
 */
const MCP_PHRASE = "called MCP servers"

/**
 * The server an MCP call went to. Both normalizers write it as the `detail`'s first part,
 * `server/tool`; a raw `mcp__<server>__<tool>` name is read too, which is what a call no
 * normalizer mapped still carries. `undefined` where neither says, as in a Codex call that
 * named no server.
 */
const serverOf = (call: ToolEntryDto): string | undefined => {
  const raw = /^mcp__(.+?)__./.exec(call.name)?.[1]
  if (raw !== undefined) return raw
  if (call.kind !== "Mcp") return undefined
  const cut = call.detail?.indexOf("/") ?? -1
  return cut > 0 ? call.detail?.slice(0, cut) : undefined
}

/**
 * One thing a run did: the phrase, and what it acted on — `undefined` where any of it is
 * unknown, which is what keeps a count from being a guess.
 */
type Did = { readonly phrase: string; readonly subjects: readonly string[] | undefined }

/** The files a dedicated tool names: its `paths`, else its `detail`, each a known file. */
const filesOf = (call: ToolEntryDto): readonly string[] | undefined => {
  const named = call.paths ?? (call.detail === undefined ? [] : [call.detail])
  return named.length > 0 && named.every(looksLikeFile) ? named : undefined
}

/** What a dedicated tool did, read from its own fields rather than from a command. */
const toolDid = (call: ToolEntryDto): Did => {
  if (call.kind === "Read" || call.kind === "Edit" || call.kind === "Write") {
    return { phrase: PHRASE[call.kind], subjects: filesOf(call) }
  }
  if (call.kind === "Grep" || call.kind === "Glob") {
    const pattern = call.detail ?? ""
    const each = call.kind === "Grep" ? alternativesOf(pattern, true) : [pattern]
    return { phrase: PHRASE[call.kind], subjects: pattern.trim() === "" ? undefined : each }
  }
  const server = serverOf(call)
  if (server !== undefined) return { phrase: MCP_PHRASE, subjects: [server] }
  // Claude's tool for loading the schemas of deferred tools: it calls none of them.
  if (call.kind === "Other" && call.name === "ToolSearch") {
    return { phrase: "loaded tools", subjects: undefined }
  }
  return { phrase: PHRASE[call.kind], subjects: undefined }
}

/**
 * What each call did, as phrases the run sentence can hold — several for a shell call that
 * did several things. The shell calls are classified together, because whether a write was
 * scratch or an edit was undone is something only the whole run can say.
 */
const didsFor = (calls: readonly ToolEntryDto[]): readonly Did[] => {
  const shell = calls.filter((call) => call.kind === "Bash")
  const verbs = shellVerbs(shell.map((call) => call.command ?? call.detail ?? ""))
  return calls.flatMap((call) => {
    if (call.kind !== "Bash") return [toolDid(call)]
    return (verbs[shell.indexOf(call)] ?? [undefined]).map((did) =>
      did === undefined
        ? { phrase: PHRASE.Bash, subjects: undefined }
        : { phrase: did.verb, subjects: did.subjects },
    )
  })
}

/**
 * Whether two spellings name one file: equal, or one is the other's absolute form. A
 * dedicated tool names a file absolutely and a shell call after `cd` names it relatively,
 * and counting both would make one file two.
 */
const sameFile = (a: string, b: string): boolean =>
  a === b ||
  (a.startsWith("/") !== b.startsWith("/") && (a.endsWith(`/${b}`) || b.endsWith(`/${a}`)))

/** Two calls' subjects for one verb as one list, each subject once. Unknown stays unknown. */
const merged = (
  phrase: string,
  into: readonly string[] | undefined,
  more: readonly string[] | undefined,
): readonly string[] | undefined => {
  if (into === undefined || more === undefined) return undefined
  const same = FILE_VERBS.has(phrase) ? sameFile : (a: string, b: string): boolean => a === b
  const all = [...into]
  for (const subject of more) if (!all.some((known) => same(known, subject))) all.push(subject)
  return all
}

/** Each phrase once, in the order the agent first did it, with its subjects across the run. */
const gathered = (dids: readonly Did[]): readonly Did[] => {
  const byPhrase = new Map<string, readonly string[] | undefined>()
  for (const { phrase, subjects } of dids) {
    byPhrase.set(
      phrase,
      byPhrase.has(phrase) ? merged(phrase, byPhrase.get(phrase), subjects) : subjects,
    )
  }
  return [...byPhrase].map(([phrase, subjects]) => ({ phrase, subjects }))
}

/** One subject as the row says it: a file by its name, a pattern trimmed and capped. */
const subjectText = (phrase: string, subject: string): string => {
  if (FILE_VERBS.has(phrase)) return subject.slice(subject.lastIndexOf("/") + 1)
  if (!CAPPED_VERBS.has(phrase)) return subject
  const text = subject.trim()
  return text.length <= SUBJECT_CAP ? text : `${text.slice(0, SUBJECT_CAP - 1)}…`
}

/**
 * A verb's detail: its one subject, or its first and a count of the rest — `report +2`.
 * **The count is stated only when every subject is known**, which `undefined` already says.
 */
const detailOf = (did: Did): string | undefined => {
  const [first, ...rest] = did.subjects ?? []
  if (first === undefined) return undefined
  const more = rest.length > 0 ? ` +${String(rest.length)}` : ""
  return `${subjectText(did.phrase, first)}${more}`
}

/**
 * The verbs that carry their detail: the `DETAILED` strongest by `RANK` among those with
 * one. A strong verb with no known subject passes its place to the next, so `Edited` over a
 * variable path still lets `checked fmt:check` say what it ran.
 */
const detailed = (dids: readonly Did[]): ReadonlySet<Did> =>
  new Set(
    dids
      .filter((did) => RANK.includes(did.phrase) && detailOf(did) !== undefined)
      .toSorted((a, b) => RANK.indexOf(a.phrase) - RANK.indexOf(b.phrase))
      .slice(0, DETAILED),
  )

/**
 * The run sentence, its verbs and leads said in `tense`.
 *
 * `Searched report +2, and read TrakControls.tsx +3` — what the calls did, each said once,
 * in the order the agent first did it, the two strongest with what they acted on. A run is
 * a stretch of working rather than a repetition of one activity (`groupRuns` carries why),
 * so the row has to be able to say several things and stay a row. **A detailed verb keeps
 * its place in the order**, so the sentence reads as what happened; a row too long for its
 * slot is cut at the end by the surface, and a detail that falls last is the one cut.
 *
 * **The list is Oxford-comma'd at two as well as at three**, which is not how a sentence
 * would ordinarily punctuate a pair. It reads as a list rather than as prose, and every row
 * in this column is the same list of the same shape — so the comma is the thing that makes
 * the second half scannable rather than parsed.
 */
const sentence = (dids: readonly Did[], tense: (words: string) => string): string => {
  const carrying = detailed(dids)
  const phrases = dids.map((did) => {
    const detail = carrying.has(did) ? detailOf(did) : undefined
    return detail === undefined
      ? tense(did.phrase)
      : `${tense(LEAD[did.phrase] ?? did.phrase)} ${detail}`
  })
  const [first, ...rest] = phrases
  if (first === undefined) return ""
  const head = first.charAt(0).toUpperCase() + first.slice(1)
  const last = rest.at(-1)
  if (last === undefined) return head
  return [head, ...rest.slice(0, -1), `and ${last}`].join(", ")
}

/**
 * What a whole run is called, when the run can hold more than one kind of call — `sentence`
 * says how it reads.
 *
 * Empty for a group with no calls in it, which `ActivityGroup` never asks about: a group
 * is only phrased once its head is known to be a call.
 */
export const phraseForRun = (calls: readonly ToolEntryDto[]): string =>
  sentence(gathered(didsFor(calls)), (words) => words)

/**
 * Each verb a shell call can earn, and each lead in front of its detail, as a call still
 * running says it. Every `ShellVerb`, `ran commands` and every `LEAD` a shell verb takes has
 * its entry — a word missing here would leave a running line half in the past tense.
 */
const PROGRESSIVE: Readonly<Record<string, string>> = {
  "ran commands": "running commands",
  read: "reading",
  edited: "editing",
  wrote: "writing",
  searched: "searching",
  called: "calling",
  listed: "listing",
  "reviewed changes": "reviewing changes",
  reviewed: "reviewing",
  "called endpoints": "calling endpoints",
  deleted: "deleting",
  moved: "moving",
  formatted: "formatting",
  tested: "testing",
  checked: "checking",
  committed: "committing",
  "took screenshots": "taking screenshots",
  "took screenshots of": "taking screenshots of",
  waited: "waiting",
}

/**
 * What a shell call still running is doing, in the run's vocabulary and in the present:
 * `Searching report…`, `Moving a.ts, and deleting c.ts…`.
 *
 * **`undefined` where nothing here can name the command** — a sentence that would say only
 * `Running commands…` — because the command itself then says more than the verb does.
 */
export const phraseForRunning = (call: ToolEntryDto): string | undefined => {
  const dids = gathered(didsFor([call]))
  if (dids.every((did) => did.phrase === PHRASE.Bash)) return undefined
  return `${sentence(dids, (words) => PROGRESSIVE[words] ?? words)}…`
}

/**
 * Whether an opened run draws each call's own name beside its argument.
 *
 * **The question is whether the head has already said which tool this was.** It has when
 * the whole run is one tool — `Read` over four paths would be `Read` said four more
 * times, and a run of shell calls is a column of commands whatever verb its head says —
 * and two things break that.
 *
 * A run of several tools, told apart by **name** rather than by kind: `Skill`,
 * `ToolSearch`, `TaskStop` and `Monitor` all normalize to `Other`, so a kind-based answer
 * would hide exactly the word that says which of them made a row. Reading names also
 * separates `Edit` from `MultiEdit`.
 *
 * And a run of one tool whose kind is `Other`, because `Called tools` names no tool at
 * all. `PHRASE`'s verb is what carries the name on every other kind — `Ran commands`,
 * `Read`, `Edited` — and `Other` is the one that has nothing to carry, which is the cost of it
 * being the escape hatch rather than a word in the vocabulary.
 *
 * **Asked of the run's built-in calls only.** An MCP call always carries its own mark in
 * the label column and never its name, so it neither needs the built-in rows labelled
 * nor tells them apart: three reads beside one MCP call stay three bare paths.
 */
export const labelsCalls = (calls: readonly ToolEntryDto[]): boolean => {
  const builtin = calls.filter((call) => call.kind !== "Mcp")
  return (
    new Set(builtin.map((call) => call.name)).size > 1 ||
    builtin.some((call) => call.kind === "Other")
  )
}
