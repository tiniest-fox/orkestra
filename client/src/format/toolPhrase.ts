/**
 * How a run of calls names itself.
 *
 * A decision about the *call* rather than about the row, which is why it is here rather
 * than inline: a group and a single call have to agree about what a `Bash` is for, and
 * two switches drift.
 *
 * **Every word a row says about a call is in this file**, including the punctuation joining
 * two of them, except the verbs `shellVerbs` reads from a shell command and the description
 * an agent wrote for one — a run holds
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
 * The verbs that can carry what they acted on, strongest first. **What changed the work
 * outranks what looked at it**, so a run that searched and then edited says what it edited.
 * A verb not here — `waited`, `delegated` — never carries anything.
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
  "ran scripts",
  "took screenshots",
  "searched",
  "reviewed changes",
  "called endpoints",
  "called MCP servers",
  "listed",
  "read",
]

/** How many verbs of a row say what they acted on; the rest stay bare. */
const DETAILED = 3

/**
 * The verbs whose subjects are file paths: merged across spellings of one file, and said as
 * the kind of file rather than its name.
 */
const FILE_VERBS: ReadonlySet<string> = new Set([
  "edited",
  "wrote",
  "deleted",
  "moved",
  "formatted",
  "tested",
  "read",
])

/** The file verbs said with a kind noun. `tested` is not one: `tested tests` says nothing. */
const KINDED_VERBS: ReadonlySet<string> = new Set([
  "edited",
  "wrote",
  "deleted",
  "moved",
  "formatted",
  "read",
])

/** The verbs whose subjects are names worth saying — a check script, an MCP server. */
const NAMED_VERBS: ReadonlySet<string> = new Set(["checked", "called MCP servers"])

/** How many kinds or names one verb says before it says none: `read code and tests`. */
const NAMED_AT_MOST = 2

/** How a verb reads in front of what it acted on, where that is not the verb itself. */
const LEAD: Readonly<Record<string, string>> = {
  checked: "ran",
  "ran scripts": "ran",
  "called MCP servers": "called",
}

/** A kind of file, as one of them and as several. */
type Noun = { readonly one: string; readonly many: string }

const noun = (one: string, many: string): Noun => ({ one, many })

/**
 * What kind of file a path is, first match wins, so a test component is a test and a
 * screenshot under a proof directory is a screenshot. **The rules read only the path's
 * general shape** — an extension, `SKILL.md`, a test or scripts directory, the proof
 * directory of the vendored `atelier` — never one project's layout. Chosen against real
 * runs, where the files agents touch are code, tests, components, docs, skills, config,
 * screenshots they took, proofs they seeded and scratch scripts.
 *
 * A path matching none has no kind, and its verb is said bare.
 */
const KIND_NOUNS: readonly (readonly [RegExp, Noun])[] = [
  [/\.(png|jpe?g|gif|webp)$/i, noun("a screenshot", "screenshots")],
  [/(^|\/)\.atelier\/proof\//, noun("a proof", "proofs")],
  [
    /\.(test|spec)\.\w+$|_(test|spec)\.\w+$|(^|\/)test_[^/]+\.py$|(^|\/)(__tests__|tests?|spec)\//,
    noun("a test", "tests"),
  ],
  [/(^|\/)SKILL\.md$/, noun("a skill", "skills")],
  [/\.(md|mdx|markdown|rst|txt)$/i, noun("a doc", "docs")],
  [
    /\.(json|jsonc|ya?ml|toml|ini|cfg|conf|lock)$|(^|\/)\.\w[\w.-]*rc(\.\w+)?$/,
    noun("config", "config"),
  ],
  [/\.(sh|bash|zsh|fish)$|(^|\/)(scripts|\.experiments)\//, noun("a script", "scripts")],
  [/\.(tsx|jsx|vue|svelte)$/, noun("a component", "components")],
  [/\.(css|scss|sass|less)$/, noun("styles", "styles")],
  [
    /\.(ts|mts|cts|js|mjs|cjs|py|rb|rs|go|java|kt|swift|c|h|cc|cpp|hpp|cs|php|exs?|scala|lua|sql)$/,
    noun("code", "code"),
  ],
]

const kindOf = (path: string): Noun | undefined =>
  KIND_NOUNS.find(([pattern]) => pattern.test(path))?.[1]

/**
 * An MCP call whose server is known: `called linear`, bare `called MCP servers`. Its own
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
 * unknown, which is what keeps a kind or a name from being a guess.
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
 * What each call did, one list per call, as phrases the run sentence can hold — several for
 * a shell call that did several things. The shell calls are classified together, because
 * whether a write was scratch or an edit was undone is something only the whole run can say.
 */
const didsFor = (calls: readonly ToolEntryDto[]): readonly (readonly Did[])[] => {
  const shell = calls.filter((call) => call.kind === "Bash")
  const verbs = shellVerbs(shell.map((call) => call.command ?? call.detail ?? ""))
  return calls.map((call) => {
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

/**
 * Files said by their kinds, each kind once in the order first met, as one of them or as
 * several: `a component`, `code and tests`. `undefined` where any file has no kind.
 */
const kindsOf = (paths: readonly string[]): readonly string[] | undefined => {
  const counts = new Map<Noun, number>()
  for (const path of paths) {
    const kind = kindOf(path)
    if (kind === undefined) return undefined
    counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }
  return [...counts].map(([kind, count]) => (count === 1 ? kind.one : kind.many))
}

/**
 * What a verb acted on, as the row says it: the kinds of file for a file verb — `a
 * component`, `code and tests` — and the names for a check or an MCP server — `lint`,
 * `linear and roundhouse`. **Never a file's name, a pattern or a count**: the row says what
 * sort of work it was, and the diff says exactly what changed.
 *
 * `undefined`, so the verb is said bare, where any subject is unknown or has no kind, and
 * where there are more than `NAMED_AT_MOST` kinds or names — a list of every kind a review
 * read is no shorter than the files.
 */
const objectOf = (did: Did): string | undefined => {
  const subjects = did.subjects ?? []
  if (subjects.length === 0) return undefined
  if (did.phrase === "ran scripts") return subjects.length === 1 ? "a script" : "scripts"
  const said = NAMED_VERBS.has(did.phrase)
    ? subjects
    : KINDED_VERBS.has(did.phrase)
      ? kindsOf(subjects)
      : undefined
  return said === undefined || said.length > NAMED_AT_MOST ? undefined : said.join(" and ")
}

/**
 * The verbs that say what they acted on: the `DETAILED` strongest by `RANK` among those
 * that can. A strong verb with nothing to say passes its place to the next, so `Edited`
 * over a variable path still lets `ran lint` say what it ran.
 */
const detailed = (dids: readonly Did[]): ReadonlySet<Did> =>
  new Set(
    dids
      .filter((did) => RANK.includes(did.phrase) && objectOf(did) !== undefined)
      .toSorted((a, b) => RANK.indexOf(a.phrase) - RANK.indexOf(b.phrase))
      .slice(0, DETAILED),
  )

/** Each verb as the row says it, in `tense`, with what it acted on where `detailed` lets it. */
const phrases = (dids: readonly Did[], tense: (words: string) => string): readonly string[] => {
  const carrying = detailed(dids)
  return dids.map((did) => {
    const object = carrying.has(did) ? objectOf(did) : undefined
    return object === undefined
      ? tense(did.phrase)
      : `${tense(LEAD[did.phrase] ?? did.phrase)} ${object}`
  })
}

/**
 * Phrases as one sentence: `Read code, edited a component, and ran lint`.
 *
 * **The list is Oxford-comma'd at two as well as at three**, which is not how a sentence
 * would ordinarily punctuate a pair. It reads as a list rather than as prose, and every row
 * in this column is the same list of the same shape — so the comma is the thing that makes
 * the second half scannable rather than parsed.
 */
const listed = (parts: readonly string[]): string => {
  const [first, ...rest] = parts
  if (first === undefined) return ""
  const head = first.charAt(0).toUpperCase() + first.slice(1)
  const last = rest.at(-1)
  if (last === undefined) return head
  return [head, ...rest.slice(0, -1), `and ${last}`].join(", ")
}

/**
 * The description the agent wrote for a shell call, where it wrote one: Claude's `detail`
 * on a call whose `command` is carried beside it. Its full stop goes, since the row may
 * continue it.
 */
const descriptionOf = (call: ToolEntryDto): string | undefined => {
  if (call.kind !== "Bash" || call.command === undefined) return undefined
  const text = call.detail?.trim().replace(/\.$/, "") ?? ""
  return text === "" ? undefined : text
}

/** The past tense the run row is in, which is how every verb here is spelled. */
const past = (words: string): string => words

/**
 * What a whole run is called.
 *
 * **The agent's own description wins wherever it wrote one**, because it says what the work
 * was for and a reading of the command can only say what it did. One described shell call
 * leads the row, and the verbs of the run's other calls follow it: `Render phone proof
 * locally to inspect, and read a screenshot`. Several described calls show the newest
 * description and `, and more`, since a run of descriptions is as long as the run.
 *
 * Otherwise the row is what the calls did, each verb once, in the order the agent first
 * did it, the `DETAILED` strongest with the kind of thing they acted on. A run is a stretch
 * of working rather than a repetition of one activity (`groupRuns` carries why), so the row
 * has to be able to say several things and stay a row; one too long for its slot is cut at
 * the end by the surface.
 *
 * Empty for a group with no calls in it, which `ActivityGroup` never asks about: a group
 * is only phrased once its head is known to be a call.
 */
export const phraseForRun = (calls: readonly ToolEntryDto[]): string => {
  const each = didsFor(calls)
  const described = calls.filter((call) => descriptionOf(call) !== undefined)
  const newest = described.at(-1)
  const description = newest === undefined ? undefined : descriptionOf(newest)
  if (description === undefined) return listed(phrases(gathered(each.flat()), past))
  if (described.length > 1) return `${description}, and more`
  const others = each.filter((_, i) => calls[i] !== newest).flat()
  return listed([description, ...phrases(gathered(others), past)])
}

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
  "called endpoints": "calling endpoints",
  "called MCP servers": "calling MCP servers",
  deleted: "deleting",
  moved: "moving",
  formatted: "formatting",
  tested: "testing",
  checked: "checking",
  committed: "committing",
  "took screenshots": "taking screenshots",
  "ran scripts": "running scripts",
  ran: "running",
  waited: "waiting",
}

/**
 * What a shell call still running is doing, in the run's vocabulary and in the present:
 * `Searching…`, `Moving code, and deleting a test…`.
 *
 * **`undefined` where nothing here can name the command** — a sentence that would say only
 * `Running commands…` — because the command itself then says more than the verb does.
 */
export const phraseForRunning = (call: ToolEntryDto): string | undefined => {
  const dids = gathered(didsFor([call]).flat())
  if (dids.every((did) => did.phrase === PHRASE.Bash)) return undefined
  return `${listed(phrases(dids, (words) => PROGRESSIVE[words] ?? words))}…`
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
