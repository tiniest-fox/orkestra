// GitHub's own lines in what git or gh printed when a write to GitHub failed — picked out by
// git's line markers and gh's exit code, never by what the words say. The engine records them
// on a failure, and the client reads them off the wire rather than finding them in text.
//
// **No phrase is matched.** *Permission to … denied*, *could not read Username* and gh's
// GraphQL sentences change with a release of either tool, and a heuristic over them breaks
// silently on an upgrade — `forge-gh.ts` argues the same for gh. So nothing here can tell a
// missing write access from a signed-out login, except where gh's exit code says so: 4 is
// gh's documented *authentication required*.

/** The prefixes git puts on a line it did not write itself, or on its final reason. */
const GIT_MARKERS = ["remote:", "ERROR:", "fatal:"] as const

/** gh's documented exit code for *authentication required*. */
export const GH_SIGNED_OUT = 4

/** What GitHub said through git or gh, verbatim and in order, credentials taken out. */
export interface GitHubSaid {
  readonly tool: "git" | "gh"
  /** gh's exit code. Absent for git, whose 128 says nothing about why. */
  readonly exit?: number
  readonly lines: readonly string[]
}

/**
 * `user:token@` taken out of every `http(s)` URL in `text` — git can echo a remote URL with
 * its credentials. An SSH URL's user is a login name rather than a credential, and is kept.
 */
export const credentialsStripped = (text: string): string =>
  text.replace(/\b(https?:\/\/)[^\s/@'"]+@/gi, "$1")

/**
 * `gh exited 1:`, or `gh pr create exited 4:` as `open-pr.sh` prints it, anywhere on a line:
 * what follows it, on that line and below, is gh's stderr.
 */
const GH_EXITED = /\bgh(?: [^\n]*?)? exited (\d+):[ \t]*/

/** `git push exited 128:` or `gh pr create exited 4:` — a write naming itself as it failed. */
const TOOL_EXITED = /\b(git|gh)(?: [^\n]*?)? exited (\d+):[ \t]*/

/** A line with what precedes git's stderr on it — `git push … exited 128: ` — taken off. */
const afterExit = (line: string): string => line.replace(/^.*? exited \d+: /, "")

const nonBlank = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "")

const ghLines = (after: string, exit: string): GitHubSaid | undefined => {
  const lines = nonBlank(after)
  return lines.length === 0 ? undefined : { tool: "gh", exit: Number(exit), lines }
}

const gitLines = (text: string): GitHubSaid | undefined => {
  const lines = text
    .split("\n")
    .map((line) => afterExit(line).trimEnd())
    .filter((line) => GIT_MARKERS.some((marker) => line.startsWith(marker)))
  return lines.length === 0 ? undefined : { tool: "git", lines }
}

const ghSaid = (text: string): GitHubSaid | undefined => {
  const found = GH_EXITED.exec(text)
  return found === null
    ? undefined
    : ghLines(text.slice(found.index + found[0].length), found[1] ?? "")
}

/**
 * GitHub's lines in `text`, where it holds any: gh's stderr after its exit, or else every line
 * git marked. `undefined` where neither tool said anything — which a caller reads as *not a
 * refusal it can explain*, and draws as it did before.
 */
export const githubSaid = (text: string): GitHubSaid | undefined => {
  const clean = credentialsStripped(text)
  return ghSaid(clean) ?? gitLines(clean)
}

/**
 * GitHub's lines in what a script printed, read only below a line where the script named the
 * write that failed — `git push exited 128:` or `gh pr create exited 4:`. An effect's output is
 * any script's, and a `fatal:` or `ERROR:` there is as likely a build's or a local git
 * command's as GitHub's: without that line nothing is read as a refusal. Below a `git` line
 * only the lines git marked are kept; below a `gh` line, everything.
 */
export const githubSaidAfterExit = (text: string): GitHubSaid | undefined => {
  const clean = credentialsStripped(text)
  const found = TOOL_EXITED.exec(clean)
  if (found === null) return undefined
  const after = clean.slice(found.index + found[0].length)
  return found[1] === "gh" ? ghLines(after, found[2] ?? "") : gitLines(after)
}
