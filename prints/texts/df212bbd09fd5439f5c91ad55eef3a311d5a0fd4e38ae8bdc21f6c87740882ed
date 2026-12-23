/**
 * A write GitHub refused, in words: the head naming the write and what it was to, and the
 * fix line under GitHub's own lines.
 *
 * **GitHub's lines are never reworded here** — the engine picked them out by git's line
 * markers or as gh's stderr, and they are drawn as they came. What is Orkestra's is the
 * head above them and the fix line below.
 *
 * **One fix for a git refusal and for any gh exit but 4**, naming both causes: telling a
 * missing write access from a signed-out login takes reading GitHub's prose, which nothing
 * here does. gh's exit 4 is its documented *authentication required*, the one cause that
 * earns a sentence of Orkestra's own — and that sentence opens the fix line, after GitHub's
 * lines rather than ahead of them.
 *
 * **It names no repository and no account.** GitHub's own line names the account it
 * refused, and nothing in the client knows which repository `origin` is.
 */

import type { GitHubRefusedDto, GitHubSaidDto } from "../api/types"

/** gh's documented exit code for *authentication required*. */
const GH_SIGNED_OUT = 4

/** What the body under a head draws: GitHub's lines, the fix, and the full original text. */
export interface GitHubWords {
  readonly lines: readonly string[]
  readonly fix: string
  /** Everything the engine kept, verbatim — drawn faded under the fix line. */
  readonly full: string
}

const signedOut = (said: GitHubSaidDto): boolean =>
  said.tool === "gh" && said.exit === GH_SIGNED_OUT

/**
 * The body's words. `then` is what pressing again does — `retry` on a notice, `merge again`
 * under the Merge press.
 */
export const githubWords = (said: GitHubSaidDto, full: string, then = "retry"): GitHubWords => ({
  lines: said.lines,
  fix: signedOut(said)
    ? `gh is not signed in to GitHub. Run gh auth login on the engine’s machine, then ${then}.`
    : `Get write access to this repository on GitHub, or sign in to GitHub, then ${then}.`,
  full,
})

/** What was being written, as the head's object: `the push of trak/x`. */
const writeOf = (refused: GitHubRefusedDto): string => {
  switch (refused.write) {
    case "push":
      return `the push of ${refused.ref}`
    case "delete":
      return `the deletion of ${refused.ref}`
    case "merge":
      return `the merge of ${refused.ref}`
    case "open":
      return `the pull request for ${refused.ref}`
  }
}

/** What gh could not do, for a signed-out gh — it never reached GitHub to be refused. */
const ghCouldNot = (refused: GitHubRefusedDto): string => {
  switch (refused.write) {
    case "push":
      return `push ${refused.ref}`
    case "delete":
      return `delete ${refused.ref}`
    case "merge":
      return `merge ${refused.ref}`
    case "open":
      return `open the pull request for ${refused.ref}`
  }
}

/** The head over the body: which write GitHub refused, and what it was to. */
export const refusedHead = (refused: GitHubRefusedDto): string =>
  signedOut(refused) ? `gh could not ${ghCouldNot(refused)}` : `GitHub refused ${writeOf(refused)}`

/** A refusal as a surface with no head of its own draws it: the head over the body. */
export interface RefusedWords extends GitHubWords {
  readonly head: string
}

export const refusedWords = (
  refused: GitHubRefusedDto,
  full: string,
  then = "retry",
): RefusedWords => ({ head: refusedHead(refused), ...githubWords(refused, full, then) })
