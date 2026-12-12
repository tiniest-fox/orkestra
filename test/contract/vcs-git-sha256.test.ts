// The git adapter against a SHA-256 repository, where every object id is 64 hex characters
// rather than 40: the git-only contracts run again over one, and the sandbox seed is made
// in the host repository's object format, whichever it is. The seed's other cases are
// here too, beside the harness that runs it.
//
// The seed runs against a sandbox on this machine's own disk — `create` makes the directory
// and `transfer` runs git here — so what it tests is the seed's git, not a runner.

import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Either, Layer, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { GitCliLayer } from "../../src/vcs/adapters/git-cli.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import type { Worktree } from "../../src/vcs/types/worktree.js"
import { git } from "../support/git.js"
import { testRepo, testRepoSha256 } from "../support/vcs-fixture.js"
import {
  type VcsUnderTest,
  vcsGitContract,
  vcsGitPushContract,
  vcsGitRemoteContract,
} from "./vcs.js"

/** Whether this machine's git can `stash push` in a SHA-256 repository, which 2.43 cannot. */
const stashesInSha256 = (): boolean => {
  const repo = mkdtempSync(join(tmpdir(), "orkestra-stash-probe-"))
  const id = ["-c", "user.name=Probe", "-c", "user.email=probe@example.com"]
  try {
    git(repo, "init", "--quiet", "--object-format=sha256")
    git(repo, ...id, "commit", "--quiet", "--allow-empty", "-m", "initial")
    writeFileSync(join(repo, "f"), "changed\n")
    git(repo, "add", "f")
    git(repo, ...id, "stash", "push", "--quiet")
    return true
  } catch {
    return false
  }
}

const sha256: VcsUnderTest = {
  label: "git, SHA-256",
  repository: testRepoSha256,
  layer: (repoDir) => GitCliLayer(repoDir).pipe(Layer.provide(NodeProcessLayer)),
  timeoutMs: 20_000,
  stashes: stashesInSha256(),
}

vcsGitContract(sha256)
vcsGitRemoteContract(sha256)
vcsGitPushContract(sha256)

const unused = Effect.die("not reached by a seed")

/** Every checkout in a sandbox that is a directory on this machine, made where `create` asks. */
const sandboxHere: SandboxesShape = {
  inUse: Effect.succeed(true),
  holds: () => Effect.succeed(true),
  placeOf: (path) => Effect.succeed({ trak: "t1", path }),
  project: Effect.succeed(undefined),
  create: (_trak, path) => Effect.sync(() => mkdirSync(path, { recursive: true })),
  status: () => Effect.succeed("absent"),
  idOf: () => Effect.succeed(undefined),
  list: unused,
  release: () => unused,
  kill: () => unused,
  expose: () => unused,
  reach: () => unused,
  healthThrough: () => unused,
  transfer: (_trak, op, cwd, path, args) =>
    Effect.try({
      try: () => {
        execFileSync("git", args(path), { cwd, stdio: "pipe" })
      },
      catch: (cause) => new GitFailed({ op, reason: String(cause) }),
    }),
  retried: () => unused,
  place: () => unused,
  write: () => unused,
  collect: () => unused,
  moveOut: () => unused,
  readInside: () => unused,
  stats: () => unused,
  copyHomeBack: () => unused,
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
}

/** What the seed left: the host repository, the sandbox's checkout, and `createWorktree`'s answer. */
interface Seeded {
  readonly repo: string
  readonly sandbox: string
  readonly worktree: Either.Either<Worktree, GitFailed>
}

/**
 * `createWorktree("t1")` under `sandboxHere`, in a fresh repository from `repository`,
 * with `then` asked before the repository is removed. `before` runs ahead of the seed.
 * With `cache`, the repository's `origin` is the record, cloned into `cache`.
 */
const seeded = (
  repository: Effect.Effect<string, never, Scope.Scope>,
  then: (seed: Seeded) => void,
  before: (sandbox: string) => void = () => undefined,
  cache?: string,
) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.flatMap(repository, (repo) =>
        Effect.gen(function* () {
          const vcs = yield* Vcs
          const sandbox = join(cache ?? repo, ".orkestra", ".worktrees", "t1")
          before(sandbox)
          const worktree = yield* Effect.either(vcs.createWorktree("t1"))
          then({ repo, sandbox, worktree })
        }).pipe(
          Effect.provide(
            GitCliLayer(repo, cache).pipe(
              Layer.provide(Layer.merge(NodeProcessLayer, Layer.succeed(Sandboxes, sandboxHere))),
            ),
          ),
        ),
      ),
    ),
  )

describe("the sandbox seed", () => {
  it.each([
    ["SHA-1", testRepo, "sha1"],
    ["SHA-256", testRepoSha256, "sha256"],
  ] as const)(
    "makes the sandbox's repository in a %s host's format, on the trak branch",
    async (_label, repository, format) => {
      await seeded(repository, ({ repo, sandbox, worktree }) => {
        expect(worktree._tag).toBe("Right")
        expect(git(sandbox, "rev-parse", "--show-object-format")).toBe(format)
        const tip = git(sandbox, "rev-parse", "HEAD")
        expect(tip).toBe(git(repo, "rev-parse", "trak/t1"))
        expect(tip).toHaveLength(format === "sha1" ? 40 : 64)
      })
    },
    20_000,
  )

  it("refuses a sandbox repository already made in the other format", async () => {
    await seeded(
      testRepoSha256,
      ({ worktree }) => {
        expect(worktree._tag).toBe("Left")
        const failed = Either.isLeft(worktree) ? worktree.left : undefined
        expect(failed?.op).toBe("start sandbox checkout")
        expect(failed?.reason).toContain("reinitialize repository with different hash")
      },
      (sandbox) => {
        mkdirSync(sandbox, { recursive: true })
        git(sandbox, "init", "--quiet", "--object-format=sha1")
      },
    )
  }, 20_000)
})

/**
 * `testRepo` with a bare `origin` in `scratch` that names `main` in `origin/HEAD`, then a
 * commit landed on `origin`'s `main` from a clone of its own, which the host never fetches
 * — so a sandbox's `origin/main` at that commit came from `origin`, not this machine.
 * `named` is the default branch the host's `origin/HEAD` names; with `cache`, a cache
 * checkout cloned there already whose `origin/HEAD` names it too.
 */
const withOrigin = (scratch: string, named = "main", cache?: string) =>
  Effect.tap(testRepo, (repo) =>
    Effect.sync(() => {
      const origin = join(scratch, "origin.git")
      git(scratch, "clone", "--quiet", "--bare", repo, origin)
      git(repo, "remote", "add", "origin", origin)
      git(repo, "fetch", "--quiet", "origin")
      git(repo, "update-ref", `refs/remotes/origin/${named}`, "HEAD")
      git(repo, "symbolic-ref", "refs/remotes/origin/HEAD", `refs/remotes/origin/${named}`)
      const clone = join(scratch, "elsewhere")
      git(scratch, "clone", "--quiet", origin, clone)
      git(
        clone,
        "-c",
        "user.name=E",
        "-c",
        "user.email=e@example.com",
        "commit",
        "--quiet",
        "--allow-empty",
        "-m",
        "theirs",
      )
      git(clone, "push", "--quiet", "origin", "main")
      if (cache === undefined) return
      git(scratch, "clone", "--quiet", origin, cache)
      git(cache, "update-ref", `refs/remotes/origin/${named}`, "HEAD")
      git(cache, "symbolic-ref", "refs/remotes/origin/HEAD", `refs/remotes/origin/${named}`)
    }),
  )

/** `body` with a scratch directory, removed after it. */
const inScratch = async (body: (scratch: string) => Promise<void>): Promise<void> => {
  const scratch = mkdtempSync(join(tmpdir(), "orkestra-seed-origin-"))
  try {
    await body(scratch)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

/**
 * What the sandbox's `origin/HEAD` names, or nothing where it is not there: `symbolic-ref
 * --quiet` exits 1 for that, and names a ref even where the ref is missing.
 */
const originHead = (sandbox: string): string | undefined => {
  try {
    return git(sandbox, "symbolic-ref", "--quiet", "refs/remotes/origin/HEAD")
  } catch {
    return undefined
  }
}

/** `origin`'s `main`, as the clone that landed on it holds it. */
const originTip = (scratch: string): string => git(join(scratch, "elsewhere"), "rev-parse", "HEAD")

describe("the sandbox seed's default branch", () => {
  it.each([
    ["this machine", false],
    ["origin", true],
  ] as const)(
    "fetches origin's main into origin/main and names it in origin/HEAD, where %s is the record",
    async (_label, onOrigin) => {
      await inScratch((scratch) =>
        seeded(
          withOrigin(scratch),
          ({ sandbox, worktree }) => {
            expect(worktree._tag).toBe("Right")
            expect(git(sandbox, "rev-parse", "refs/remotes/origin/main")).toBe(originTip(scratch))
            expect(originHead(sandbox)).toBe("refs/remotes/origin/main")
            expect(git(sandbox, "rev-parse", "--abbrev-ref", "HEAD")).toBe("trak/t1")
          },
          () => undefined,
          onOrigin ? join(scratch, "cache") : undefined,
        ),
      )
    },
    20_000,
  )

  it.each([
    ["this machine", false],
    ["origin", true],
  ] as const)(
    "seeds without origin/HEAD where origin lacks the default branch named, where %s is the record",
    async (_label, onOrigin) => {
      await inScratch((scratch) => {
        const cache = onOrigin ? join(scratch, "cache") : undefined
        return seeded(
          withOrigin(scratch, "gone", cache),
          ({ sandbox, worktree }) => {
            expect(worktree._tag).toBe("Right")
            expect(git(sandbox, "rev-parse", "--abbrev-ref", "HEAD")).toBe("trak/t1")
            expect(originHead(sandbox)).toBeUndefined()
            expect(
              git(sandbox, "for-each-ref", "--format=%(refname)", "refs/remotes"),
            ).not.toContain("gone")
          },
          undefined,
          cache,
        )
      })
    },
    20_000,
  )
})
