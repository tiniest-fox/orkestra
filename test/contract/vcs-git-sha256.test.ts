// The git adapter against a SHA-256 repository, where every object id is 64 hex characters
// rather than 40: the git-only contracts run again over one, and the sandbox seed is made
// in the host repository's object format, whichever it is. The seed's other cases are
// here too, beside the harness that runs it.
//
// The seed runs against a sandbox on this machine's own disk — `create` makes the directory
// and `transfer` runs git here — so what it tests is the seed's git, not a runner.

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Deferred, Effect, Either, Fiber, Layer, type Scope, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Process, type ProcessSpec } from "../../src/agent/ports/process.js"
import { GitCliLayer } from "../../src/vcs/adapters/git-cli.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import type { Worktree } from "../../src/vcs/types/worktree.js"
import { git } from "../support/git.js"
import { testRepo, testRepoSha256, unbornRepo } from "../support/vcs-fixture.js"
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

/** The real `Process`, with the seed's unshallow held until `release`. */
const unshallowHeld = (release: Deferred.Deferred<void>) =>
  Layer.effect(
    Process,
    Effect.map(Process, (real) => ({
      ...real,
      spawn: (spec: ProcessSpec) =>
        spec.command === "sh" && spec.args.includes("unshallow")
          ? Effect.andThen(Deferred.await(release), real.spawn(spec))
          : real.spawn(spec),
    })),
  ).pipe(Layer.provide(NodeProcessLayer))

/** A commit in `dir`, on its own identity, with nothing staged. */
const commitIn = (dir: string, message: string): void => {
  const id = ["-c", "user.name=E", "-c", "user.email=e@example.com"]
  git(dir, ...id, "commit", "--quiet", "--allow-empty", "-m", message)
}

/** How many commits `ref` reaches in `dir`. */
const reached = (dir: string, ref: string): number => Number(git(dir, "rev-list", "--count", ref))

/**
 * `startWorktree("t1")` over `withOrigin` and the seed run to the checkout, with the
 * unshallow held: `during` is asked of the shallow checkout, then the unshallow is let go,
 * and `after` is asked once it has run. `before` runs in the host repository first.
 */
const shallowSeeded = (
  before: (repo: string) => void,
  during: (sandbox: string, repo: string) => void,
  after: (sandbox: string, repo: string, scratch: string) => Effect.Effect<void, GitFailed, Vcs>,
) =>
  inScratch((scratch) => {
    const release = Effect.runSync(Deferred.make<void>())
    return Effect.runPromise(
      Effect.scoped(
        Effect.flatMap(withOrigin(scratch), (repo) =>
          Effect.gen(function* () {
            before(repo)
            const vcs = yield* Vcs
            const sandbox = join(repo, ".orkestra", ".worktrees", "t1")
            const started = yield* vcs.startWorktree("t1", undefined, [])
            // The checkout is not made until the seed runs.
            expect(existsSync(join(sandbox, ".git"))).toBe(false)
            const unshallow = yield* started.seed ?? Effect.die("a new sandbox owes its seed")
            const deepening = yield* Effect.fork(unshallow)
            during(sandbox, repo)
            yield* Deferred.succeed(release, undefined)
            yield* Fiber.join(deepening)
            yield* after(sandbox, repo, scratch)
          }).pipe(
            Effect.provide(
              GitCliLayer(repo).pipe(
                Layer.provide(
                  Layer.merge(unshallowHeld(release), Layer.succeed(Sandboxes, sandboxHere)),
                ),
              ),
            ),
          ),
        ),
      ),
    )
  })

/**
 * `sandboxHere` with its first `transfer` — the seed push — failing, as a dropped `ext::`
 * transport does.
 */
const pushFailsOnce = (): SandboxesShape => {
  let failed = false
  return {
    ...sandboxHere,
    transfer: (trak, op, cwd, path, args) => {
      if (failed) return sandboxHere.transfer(trak, op, cwd, path, args)
      failed = true
      return Effect.fail(new GitFailed({ op, reason: "the transport dropped" }))
    },
  }
}

/**
 * A commit `origin` lacks on `repo`'s `trak/t1`, then `createWorktree("t1")` twice under
 * `pushFailsOnce`: the first seed fails at its push, and the second runs whole. Answers the
 * tip, and the sandbox's `HEAD`, its branch and the refs the seed kept under `refs/orkestra`.
 */
const reseeded = (repo: string) =>
  Effect.gen(function* () {
    const tip = git(repo, "commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "not on origin")
    git(repo, "update-ref", "refs/heads/trak/t1", tip)
    const vcs = yield* Vcs
    const sandbox = join(repo, ".orkestra", ".worktrees", "t1")
    expect((yield* Effect.either(vcs.createWorktree("t1")))._tag).toBe("Left")
    // The clone came, and the branch did not: the sandbox reads as unseeded.
    expect(git(sandbox, "for-each-ref", "--format=%(refname)", "refs/heads")).toBe("")
    expect((yield* Effect.either(vcs.createWorktree("t1")))._tag).toBe("Right")
    return {
      tip,
      head: git(sandbox, "rev-parse", "HEAD"),
      branch: git(sandbox, "rev-parse", "--abbrev-ref", "HEAD"),
      kept: git(sandbox, "for-each-ref", "--format=%(refname)", "refs/orkestra"),
    }
  }).pipe(
    Effect.provide(
      GitCliLayer(repo).pipe(
        Layer.provide(Layer.merge(NodeProcessLayer, Layer.succeed(Sandboxes, pushFailsOnce()))),
      ),
    ),
  )

describe("the sandbox seed's shallow clone", () => {
  it("checks out the trak branch from one commit, where git log and a commit work before the unshallow, and full history after", async () => {
    await shallowSeeded(
      () => undefined,
      (sandbox, repo) => {
        expect(git(sandbox, "rev-parse", "--is-shallow-repository")).toBe("true")
        expect(git(sandbox, "rev-parse", "--abbrev-ref", "HEAD")).toBe("trak/t1")
        expect(git(sandbox, "rev-parse", "HEAD")).toBe(git(repo, "rev-parse", "trak/t1"))
        expect(git(sandbox, "log", "--format=%s").split("\n")).toHaveLength(1)
        commitIn(sandbox, "during the unshallow")
        expect(reached(sandbox, "HEAD")).toBe(2)
      },
      (sandbox, repo, scratch) =>
        Effect.gen(function* () {
          expect(git(sandbox, "rev-parse", "--is-shallow-repository")).toBe("false")
          expect(reached(sandbox, "HEAD")).toBe(reached(repo, "trak/t1") + 1)
          expect(git(sandbox, "rev-parse", "refs/remotes/origin/main")).toBe(originTip(scratch))
          expect(originHead(sandbox)).toBe("refs/remotes/origin/main")
          // A transfer out of the sandbox: the commit made there reaches this machine.
          yield* (yield* Vcs).fetchWork("t1")
          expect(git(repo, "rev-parse", "trak/t1")).toBe(git(sandbox, "rev-parse", "HEAD"))
        }),
    )
  }, 20_000)

  it("pushes the trak branch's commits origin lacks over the commit it cloned", async () => {
    await shallowSeeded(
      (repo) => {
        const tip = git(repo, "commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "not on origin")
        git(repo, "update-ref", "refs/heads/trak/t1", tip)
      },
      (sandbox, repo) => {
        expect(git(sandbox, "rev-parse", "--is-shallow-repository")).toBe("true")
        expect(git(sandbox, "rev-parse", "--abbrev-ref", "HEAD")).toBe("trak/t1")
        expect(git(sandbox, "rev-parse", "HEAD")).toBe(git(repo, "rev-parse", "trak/t1"))
        expect(git(sandbox, "log", "-1", "--format=%s")).toBe("not on origin")
        expect(reached(sandbox, "HEAD")).toBe(2)
      },
      (sandbox, repo) =>
        Effect.sync(() => {
          expect(git(sandbox, "rev-parse", "--is-shallow-repository")).toBe("false")
          expect(reached(sandbox, "HEAD")).toBe(reached(repo, "trak/t1"))
        }),
    )
  }, 20_000)

  it("seeds again after a seed push failed, onto the tip this machine holds rather than the commit it cloned", async () => {
    await inScratch(async (scratch) => {
      const { tip, head, branch, kept } = await Effect.runPromise(
        Effect.scoped(Effect.flatMap(withOrigin(scratch), reseeded)),
      )
      expect(head).toBe(tip)
      expect(branch).toBe("trak/t1")
      expect(kept).toBe("")
    })
  }, 20_000)
})

/** The real `Process`, keeping each seed exec's steps in `execs` and every line it printed in `said`. */
const seedWatched = (execs: (readonly string[])[], said: string[]) =>
  Layer.effect(
    Process,
    Effect.map(Process, (real) => ({
      ...real,
      spawn: (spec: ProcessSpec) => {
        if (spec.command !== "sh") return real.spawn(spec)
        execs.push(spec.args.slice(3))
        return Effect.map(real.spawn(spec), (spawned) => ({
          ...spawned,
          lines: Stream.tap(spawned.lines, (line) => Effect.sync(() => void said.push(line))),
        }))
      },
    })),
  ).pipe(Layer.provide(NodeProcessLayer))

/**
 * A commit on `dir`'s `trak/t1` over its tip, adding `own/file.txt`, so the commit's root
 * tree and the tree of `own` are its alone. Answers the commit.
 */
const ownTreeCommit = (dir: string): string => {
  const made = (args: readonly string[], input: string): string =>
    execFileSync("git", args, { cwd: dir, input, encoding: "utf8" }).trim()
  const blob = made(["hash-object", "-w", "--stdin"], "only here\n")
  const own = made(["mktree"], `100644 blob ${blob}\tfile.txt\n`)
  const tree = made(["mktree"], `${git(dir, "ls-tree", "trak/t1")}\n040000 tree ${own}\town\n`)
  const tip = git(dir, "commit-tree", tree, "-p", "trak/t1", "-m", "its own tree")
  git(dir, "update-ref", "refs/heads/trak/t1", tip)
  return tip
}

/**
 * `from`'s `trak/t1` fetched into a new repository at `sandbox` under the same name, each
 * object loose, and nothing checked out.
 */
const fetchedUnchecked = (from: string, sandbox: string): void => {
  mkdirSync(sandbox, { recursive: true })
  git(sandbox, "init", "--quiet")
  git(
    sandbox,
    "-c",
    "fetch.unpackLimit=100000",
    "fetch",
    "--quiet",
    from,
    "+refs/heads/trak/t1:refs/heads/trak/t1",
  )
}

/** What git said where `args` failed in `cwd`, and `undefined` where it succeeded. */
const gitFailing = (cwd: string, ...args: readonly string[]): string | undefined => {
  try {
    git(cwd, ...args)
    return undefined
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause)
  }
}

/** What a seed run over a sandbox an earlier seed left did: its execs and their lines, its pushes, and its answer. */
interface Reseeded {
  readonly sandbox: string
  readonly tip: string
  readonly execs: readonly (readonly string[])[]
  readonly said: readonly string[]
  readonly pushes: number
  readonly answer: Either.Either<void, GitFailed>
}

const MARK = { file: ".orkestra/.seed/status", line: "ready" }

/**
 * `startWorktree("t1")` with `MARK` over `withOrigin`, where `onOrigin` says whether `origin`
 * is the record. `trak/t1` then gains `ownTreeCommit`, which `origin` lacks — so where this
 * machine is the record, a push follows the clone. `shape` makes the sandbox as an earlier
 * seed left it, given the repository the seed reads and the tip, then the seed runs,
 * unshallow and all, and `then` is asked before the repositories are removed.
 */
const seedOver = (
  scratch: string,
  onOrigin: boolean,
  shape: (sandbox: string, from: string, tip: string) => void,
  then: (reseeded: Reseeded) => void,
): Promise<void> => {
  const cache = onOrigin ? join(scratch, "cache") : undefined
  const execs: (readonly string[])[] = []
  const said: string[] = []
  let pushes = 0
  const counted: SandboxesShape = {
    ...sandboxHere,
    transfer: (trak, op, cwd, path, args) => {
      pushes += 1
      return sandboxHere.transfer(trak, op, cwd, path, args)
    },
  }
  return Effect.runPromise(
    Effect.scoped(
      Effect.flatMap(withOrigin(scratch, "main", cache), (repo) =>
        Effect.gen(function* () {
          const vcs = yield* Vcs
          const from = cache ?? repo
          const sandbox = join(from, ".orkestra", ".worktrees", "t1")
          const started = yield* vcs.startWorktree("t1", undefined, [MARK])
          const tip = ownTreeCommit(from)
          shape(sandbox, from, tip)
          const seed = started.seed ?? Effect.die("a new sandbox owes its seed")
          const answer = yield* Effect.either(Effect.flatten(seed))
          then({ sandbox, tip, execs, said, pushes, answer })
        }).pipe(
          Effect.provide(
            GitCliLayer(repo, cache).pipe(
              Layer.provide(
                Layer.merge(seedWatched(execs, said), Layer.succeed(Sandboxes, counted)),
              ),
            ),
          ),
        ),
      ),
    ),
  )
}

describe("a sandbox seed an earlier one left unfinished", () => {
  // Each record takes its own path: from this machine, the clone brings `origin`'s commit and
  // a push brings the tip; from `origin`, the clone brings the tip and nothing is pushed.
  it.each([
    ["this machine", false],
    ["origin", true],
  ] as const)(
    "fetches the branch again over an object store missing a tree, where %s is the record",
    async (_label, onOrigin) => {
      await inScratch((scratch) =>
        seedOver(
          scratch,
          onOrigin,
          (sandbox, from, tip) => {
            fetchedUnchecked(from, sandbox)
            // One tree gone from the object store, as a partly restored disk leaves it.
            const tree = git(sandbox, "rev-parse", `${tip}:own`)
            const loose = join(sandbox, ".git", "objects", tree.slice(0, 2), tree.slice(2))
            expect(existsSync(loose)).toBe(true)
            rmSync(loose)
            expect(gitFailing(sandbox, "checkout", "--quiet", "trak/t1")).toContain(
              "unable to read tree",
            )
            expect(gitFailing(sandbox, "rev-parse", "--verify", "--quiet", "HEAD")).toBeDefined()
          },
          ({ sandbox, tip, said, pushes, answer }) => {
            expect(Either.isLeft(answer) ? answer.left.reason : "").toBe("")
            expect(said.slice(0, 2)).toEqual(["unheld", "cloned"])
            expect(pushes).toBe(onOrigin ? 0 : 1)
            expect(git(sandbox, "rev-parse", "--abbrev-ref", "HEAD")).toBe("trak/t1")
            expect(git(sandbox, "rev-parse", "HEAD")).toBe(tip)
            expect(readFileSync(join(sandbox, "own", "file.txt"), "utf8")).toBe("only here\n")
            expect(readFileSync(join(sandbox, MARK.file), "utf8")).toBe(`${MARK.line}\n`)
            expect(git(sandbox, "for-each-ref", "--format=%(refname)", "refs/orkestra")).toBe("")
          },
        ),
      )
    },
    20_000,
  )

  it.each([
    ["this machine", false],
    ["origin", true],
  ] as const)(
    "leaves a sandbox whose HEAD names a commit as it stands, with no fetch and no push, where %s is the record",
    async (_label, onOrigin) => {
      await inScratch((scratch) =>
        seedOver(
          scratch,
          onOrigin,
          (sandbox, from, tip) => {
            // Seeded at the commit before the tip, and checked out there.
            git(from, "update-ref", "refs/heads/trak/t1", `${tip}~1`)
            fetchedUnchecked(from, sandbox)
            git(sandbox, "checkout", "--quiet", "trak/t1")
            git(from, "update-ref", "refs/heads/trak/t1", tip)
          },
          ({ sandbox, tip, execs, said, pushes, answer }) => {
            expect(Either.isLeft(answer) ? answer.left.reason : "").toBe("")
            // One exec, and no unshallow after it.
            expect(execs).toHaveLength(1)
            expect(said).toEqual([])
            expect(pushes).toBe(0)
            // The tip never reached the sandbox, by fetch or by push.
            expect(gitFailing(sandbox, "cat-file", "-e", tip)).toBeDefined()
            expect(git(sandbox, "log", "-1", "--format=%s")).not.toBe("its own tree")
            expect(git(sandbox, "rev-parse", "--abbrev-ref", "HEAD")).toBe("trak/t1")
            expect(readFileSync(join(sandbox, MARK.file), "utf8")).toBe(`${MARK.line}\n`)
          },
        ),
      )
    },
    20_000,
  )
})

describe("a sandboxed trak started in a repository with no commits", () => {
  it("makes its branch off a new empty root, leaving the host's index and files alone", async () => {
    await seeded(unbornRepo, ({ repo, sandbox, worktree }) => {
      expect(worktree._tag).toBe("Right")
      const root = git(repo, "rev-parse", "refs/heads/main")
      expect(git(repo, "rev-parse", "main^{tree}")).toBe(
        git(repo, "hash-object", "-t", "tree", "/dev/null"),
      )
      expect(Either.getOrUndefined(worktree)?.base).toBe(root)
      expect(git(repo, "rev-parse", "trak/t1")).toBe(root)
      expect(git(repo, "rev-parse", "refs/orkestra/base/trak/t1")).toBe(root)
      expect(git(repo, "symbolic-ref", "refs/orkestra/fork/trak/t1")).toBe("refs/heads/main")
      expect(git(sandbox, "rev-parse", "HEAD")).toBe(root)
      expect(git(repo, "ls-files")).toBe("README.md")
      expect(git(repo, "status", "--porcelain", "--", "README.md", ".gitignore")).toBe(
        "A  README.md\n?? .gitignore",
      )
    })
  }, 20_000)
})
