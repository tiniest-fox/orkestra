// types: a write to GitHub that git or gh failed, as the parts a person reads — which write,
// of what, and GitHub's own lines.

import { Schema } from "effect"
import { githubSaid } from "@orkestra/shared/github"

/**
 * A write to GitHub that failed, carried beside the reason on `GitFailed`, and from there
 * onto `WorktreeFailed`, `MergeFailed` and `TrakState.Failed`, so a surface can lead with
 * GitHub's own lines rather than with the command that carried them.
 *
 * `write` is what Orkestra was doing and `ref` what it was doing it to — a branch, or
 * `#142` for a pull request. `lines` are GitHub's, verbatim, picked out by git's line
 * markers or as gh's stderr — see `githubSaid` — and `exit` is gh's exit code, absent for
 * git. Nothing here says *why* GitHub refused: telling a missing write access from a
 * signed-out login takes reading GitHub's prose, except gh's exit 4.
 *
 * A `Schema` as well as a type, because it is read back out of a stored log.
 */
export const GitHubRefused = Schema.Struct({
  write: Schema.Literal("push", "delete", "merge", "open"),
  ref: Schema.String,
  tool: Schema.Literal("git", "gh"),
  exit: Schema.optional(Schema.Number),
  lines: Schema.Array(Schema.String),
})
export type GitHubRefused = Schema.Schema.Type<typeof GitHubRefused>

/**
 * The refusal in `text`, a failed write's output, where GitHub said anything in it, and
 * `undefined` where it did not — a timeout, a spawn that failed, a git that printed no
 * marked line. Only for text a write to GitHub printed: a `fatal:` from any other git
 * command is git's own, not GitHub's.
 */
export const githubRefused = (
  write: GitHubRefused["write"],
  ref: string,
  text: string,
): GitHubRefused | undefined => {
  const said = githubSaid(text)
  return said === undefined ? undefined : { write, ref, ...said }
}
