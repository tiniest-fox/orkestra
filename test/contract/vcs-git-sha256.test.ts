// The git adapter against a SHA-256 repository, where every object id is 64 hex characters
// rather than 40: the git-only contracts run again over one, and the sandbox seed is made
// in the host repository's object format, whichever it is.
//
// The seed runs against a sandbox on this machine's own disk — `create` makes the directory
// and `transfer` runs git here — so what it tests is the seed's git, not a runner.

import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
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
 */
const seeded = (
  repository: Effect.Effect<string, never, Scope.Scope>,
  then: (seed: Seeded) => void,
  before: (sandbox: string) => void = () => undefined,
) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.flatMap(repository, (repo) =>
        Effect.gen(function* () {
          const vcs = yield* Vcs
          const sandbox = join(repo, ".orkestra", ".worktrees", "t1")
          before(sandbox)
          const worktree = yield* Effect.either(vcs.createWorktree("t1"))
          then({ repo, sandbox, worktree })
        }).pipe(
          Effect.provide(
            GitCliLayer(repo).pipe(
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
