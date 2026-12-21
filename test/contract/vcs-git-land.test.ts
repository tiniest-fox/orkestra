// A merge onto the default branch under an external store, landed in the project's sandbox
// when `origin` names no default branch yet — as a trak started in an empty repository
// leaves it: the cache's unborn branch given a root commit, and only the trak's branch
// pushed. And whether the default branch holds a commit, read off `origin` there.
//
// Real git throughout. The project's sandbox is the cache checkout itself, so the landing
// script runs in a clone of `origin` as it does on the runner's machine.

import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { GitCliLayer } from "../../src/vcs/adapters/git-cli.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { BranchName, CommitSha, MergeInto } from "../../src/vcs/types/worktree.js"
import { git } from "../support/git.js"

const unused = Effect.die("not reached by a landing")

/** No trak in a sandbox, and the project's place the cache checkout at `cache`. */
const projectAt = (cache: string): SandboxesShape => ({
  inUse: Effect.succeed(false),
  holds: () => Effect.succeed(false),
  placeOf: () => Effect.succeed(undefined),
  project: Effect.succeed({ trak: "project", path: cache }),
  create: () => unused,
  status: () => unused,
  idOf: () => Effect.succeed(undefined),
  list: unused,
  release: () => unused,
  kill: () => unused,
  expose: () => unused,
  reach: () => unused,
  healthThrough: () => unused,
  transfer: () => unused,
  retried: (_trak, _op, work) => work,
  place: () => unused,
  write: () => unused,
  collect: () => unused,
  moveOut: () => unused,
  readInside: () => unused,
  stats: () => unused,
  copyHomeBack: () => Effect.void,
  copyHomeIn: () => unused,
  awake: () => unused,
  lost: () => unused,
  resuming: () => Effect.succeed(false),
  remakeWith: () => unused,
  stopIdleUnder: () => unused,
  waitingBy: () => unused,
  rebuild: () => unused,
  rebuildOf: () => unused,
  leftBehindTo: () => Effect.void,
  asWork: (work) => work,
  shell: () => unused,
})

const ID = ["-c", "user.name=Test", "-c", "user.email=test@example.com"]

/**
 * An empty bare `origin`, a clone of it to start in, and the cache checkout's path. A trak
 * `t1` is started under the external store, given a commit, and only its branch pushed.
 */
const emptyOrigin = () => {
  const scratch = mkdtempSync(join(tmpdir(), "orkestra-land-"))
  const origin = join(scratch, "origin.git")
  git(scratch, "init", "--quiet", "--bare", "--initial-branch=main", origin)
  const start = join(scratch, "start")
  git(scratch, "clone", "--quiet", origin, start)
  git(start, "config", "user.name", "Test")
  git(start, "config", "user.email", "test@example.com")
  return { origin, start, cache: join(scratch, "cache") }
}

const landing = <A, E>(
  p: ReturnType<typeof emptyOrigin>,
  work: Effect.Effect<A, E, Vcs>,
): Promise<A> =>
  Effect.runPromise(
    work.pipe(
      Effect.provide(
        GitCliLayer(p.start, p.cache).pipe(
          Layer.provide(
            Layer.merge(NodeProcessLayer, Layer.succeed(Sandboxes, projectAt(p.cache))),
          ),
        ),
      ),
    ),
  )

/** `trak/t1` started in the cache, given a commit, and pushed alone. The root commit. */
const startedAndPushed = (p: ReturnType<typeof emptyOrigin>) =>
  Effect.gen(function* () {
    const worktree = yield* (yield* Vcs).createWorktree("t1")
    writeFileSync(join(worktree.path, "work.txt"), "work\n")
    git(worktree.path, "add", "work.txt")
    git(worktree.path, ...ID, "commit", "--quiet", "-m", "work")
    git(p.cache, "push", "--quiet", "origin", "trak/t1")
    return git(p.cache, "rev-parse", "refs/heads/main")
  })

const merged = Effect.flatMap(Vcs, (vcs) =>
  vcs.merge(MergeInto.Host(), BranchName.make("trak/t1"), "Merge trak/t1"),
)

describe("a landing onto the default branch where origin names none", () => {
  it("makes main on origin from the root commit, and the cache's origin/HEAD names it", async () => {
    const p = emptyOrigin()
    const { root, outcome } = await landing(
      p,
      Effect.gen(function* () {
        const made = yield* startedAndPushed(p)
        expect(git(p.origin, "for-each-ref", "--format=%(refname)", "refs/heads/")).toBe(
          "refs/heads/trak/t1",
        )
        return { root: made, outcome: yield* merged }
      }),
    )
    expect(outcome._tag).toBe("Merged")
    const tip = git(p.origin, "rev-parse", "refs/heads/main")
    expect(outcome).toEqual({ _tag: "Merged", sha: tip })
    expect(git(p.origin, "rev-parse", `${tip}^1`)).toBe(root)
    expect(git(p.origin, "rev-parse", `${tip}^2`)).toBe(git(p.origin, "rev-parse", "trak/t1"))
    expect(git(p.cache, "symbolic-ref", "refs/remotes/origin/HEAD")).toBe(
      "refs/remotes/origin/main",
    )
    expect(git(p.cache, "rev-parse", "refs/remotes/origin/main")).toBe(tip)
  }, 30_000)

  // The cache's `origin/HEAD` is taken away between the two, so the second asks `origin`
  // whether the branch is there rather than being told by the first's naming it.
  it("moves nothing when it lands the same branch a second time", async () => {
    const p = emptyOrigin()
    const { first, second } = await landing(
      p,
      Effect.gen(function* () {
        yield* startedAndPushed(p)
        const once = yield* merged
        git(p.cache, "symbolic-ref", "--delete", "refs/remotes/origin/HEAD")
        return { first: once, second: yield* merged }
      }),
    )
    const tip = git(p.origin, "rev-parse", "refs/heads/main")
    expect(first).toEqual({ _tag: "Merged", sha: tip })
    expect(second).toEqual({ _tag: "Merged", sha: tip })
    expect(git(p.origin, "rev-list", "--count", "refs/heads/main")).toBe("3")
  }, 30_000)
})

describe("whether the default branch holds a commit under an external store", () => {
  it("reads origin's branch, fetched, and not the cache's", async () => {
    const p = emptyOrigin()
    const { before, after } = await landing(
      p,
      Effect.gen(function* () {
        yield* startedAndPushed(p)
        const sha = CommitSha.make(git(p.cache, "rev-parse", "trak/t1"))
        const vcs = yield* Vcs
        const unlanded = yield* vcs.holdsCommit(MergeInto.Host(), sha)
        // A person lands the trak's branch on `origin` by hand, past the cache.
        git(p.start, "fetch", "--quiet", "origin", "trak/t1")
        git(p.start, "push", "--quiet", "origin", "FETCH_HEAD:refs/heads/main")
        git(p.cache, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main")
        return { before: unlanded, after: yield* vcs.holdsCommit(MergeInto.Host(), sha) }
      }),
    )
    expect(before).toBe(false)
    expect(after).toBe(true)
  }, 30_000)
})

// The cache was cloned while `origin` was empty, so its `HEAD` names an unborn `main`; `main`
// and a trak's branch cut from it were then pushed from elsewhere, and the cache fetched
// them. `origin` holds `main`, but nothing here names it the default branch.
describe("a landing where origin holds main but the cache names no default branch", () => {
  it("lands on main rather than refusing", async () => {
    const p = emptyOrigin()
    const landed = await landing(
      p,
      Effect.gen(function* () {
        git(p.start, ...ID, "commit", "--quiet", "--allow-empty", "-m", "root")
        git(p.start, "push", "--quiet", "origin", "main")
        git(p.start, "checkout", "--quiet", "-b", "trak/t1")
        writeFileSync(join(p.start, "work.txt"), "work\n")
        git(p.start, "add", "work.txt")
        git(p.start, ...ID, "commit", "--quiet", "-m", "work")
        git(p.start, "push", "--quiet", "origin", "trak/t1")
        git(p.cache, "fetch", "--quiet", "origin")
        return yield* Effect.either(merged)
      }),
    )
    expect(landed).toMatchObject({ _tag: "Right", right: { _tag: "Merged" } })
    const work = git(p.origin, "rev-parse", "refs/heads/trak/t1")
    git(p.origin, "merge-base", "--is-ancestor", work, "refs/heads/main")
  }, 30_000)
})
