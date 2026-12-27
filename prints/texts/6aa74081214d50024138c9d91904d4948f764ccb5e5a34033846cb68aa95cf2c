import { Data } from "effect"
import type { RunnerFailure } from "../../agent/types/runner-failure.js"
import type { GitHubRefused } from "./github-refused.js"

/**
 * A git command that did not exit zero, or could not be spawned at all.
 *
 * One error for every cause, for the reason `LoadFailed` is one: the caller's
 * response is the same in each case — record `op: reason` on the trak and stop.
 * Nothing branches on *which* git command failed, because there is nothing
 * useful to do differently about `worktree add` versus `commit`.
 *
 * `Data.TaggedError`, not a bare `Error` subclass: `_tag` is what makes it
 * catchable by name and discriminable inside a union, and every other module's
 * errors are declared this way.
 */
export class GitFailed extends Data.TaggedError("GitFailed")<{
  /** What we were doing, in the caller's words: `create worktree`, `commit`. */
  readonly op: string
  readonly reason: string
  /** The runner verb that failed, where git was talking to a sandbox through one. */
  readonly runner?: RunnerFailure
  /**
   * Where a remake of the sandbox kept its uncommitted changes, where it failed before
   * putting them back — `refs/orkestra/carried/<trak>` in the project.
   */
  readonly carried?: string
  /** GitHub's refusal, where this was a write to GitHub and GitHub said why. */
  readonly github?: GitHubRefused
  /**
   * Set where a commit in a sandbox found its checkout's `HEAD` unborn: no commit checked
   * out, so nothing made there is on the trak's branch, and nothing was committed.
   */
  readonly unborn?: true
  /**
   * Set where a commit found its trak with no sandbox: nothing was committed, and whatever
   * the sandbox held past this machine's copy of the branch is gone.
   */
  readonly absent?: true
  /**
   * Set where a sandbox answered and its checkout's directory holds no `.git`: no git
   * command can commit there or fetch from it. **Never for a `.git` that git refuses or
   * cannot read**, which may still hold the trak's commits.
   */
  readonly noRepository?: true
}> {
  /** That `op: reason` line, as the `Error` message — `GitCliLayer` can fail a boot with
   * this, and `serve.ts` reports one by rendering the `Cause`. */
  override get message(): string {
    return `${this.op}: ${this.reason}`
  }
}
