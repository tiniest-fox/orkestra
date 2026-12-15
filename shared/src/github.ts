// GitHub's own lines in what git or gh printed when a write to GitHub failed — picked out by
// git's line markers and gh's exit code, never by what the words say. One copy, here, where
// the engine, which records them on a failure, and the client, which finds them in a refusal's
// text, both reach it.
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

/** A line with what precedes git's stderr on it — `git push … exited 128: ` — taken off. */
const afterExit = (line: string): string => line.replace(/^.*? exited \d+: /, "")

const ghSaid = (text: string): GitHubSaid | undefined => {
  const found = GH_EXITED.exec(text)
  if (found === null) return undefined
  const lines = text
    .slice(found.index + found[0].length)
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "")
  return lines.length === 0 ? undefined : { tool: "gh", exit: Number(found[1]), lines }
}

const gitSaid = (text: string): GitHubSaid | undefined => {
  const lines = text
    .split("\n")
    .map((line) => afterExit(line).trimEnd())
    .filter((line) => GIT_MARKERS.some((marker) => line.startsWith(marker)))
  return lines.length === 0 ? undefined : { tool: "git", lines }
}

/**
 * GitHub's lines in `text`, where it holds any: gh's stderr after its exit, or else every line
 * git marked. `undefined` where neither tool said anything — which a caller reads as *not a
 * refusal it can explain*, and draws as it did before.
 */
export const githubSaid = (text: string): GitHubSaid | undefined => {
  const clean = credentialsStripped(text)
  return ghSaid(clean) ?? gitSaid(clean)
}
