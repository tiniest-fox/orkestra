// The git adapter against real git. Slower than the rest of the suite and worth
// it: this is the layer `pnpm ork` runs, and until it existed the only thing
// exercising a worktree was a second implementation written for the tests.

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer, Logger, Ref } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Process } from "../../src/agent/ports/process.js"
import { GitCliLayer } from "../../src/vcs/adapters/git-cli.js"
import { branchFor, worktreePathFor } from "../../src/vcs/logic/paths.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import {
  ChangeRange,
  CommitSha,
  KeptWork,
  Removal,
  type Worktree,
  WorktreePath,
} from "../../src/vcs/types/worktree.js"
import { git as gitIn } from "../support/git.js"
import { testRepo, unbornRepo, unbornSandbox } from "../support/vcs-fixture.js"
import { recordingPreparation } from "../support/preparation.js"
import { type VcsUnderTest, vcsContract } from "./vcs.js"

const git: VcsUnderTest = {
  label: "git",
  repository: testRepo,
  layer: (repoDir) => GitCliLayer(repoDir).pipe(Layer.provide(NodeProcessLayer)),
  timeoutMs: 20_000,
}

// The git-only cases are in `vcs-git-only.test.ts`, `vcs-git-remote.test.ts` and
// `vcs-git-push.test.ts`, so the four files run beside each other rather than one after
// another.
vcsContract(git)

describe("the git adapter's own startup", () => {
  it("fails where there is no repository, rather than finding one further up", async () => {
    // `git` walks up until it finds a `.git`, so a wrong starting directory does
    // not error — it silently retargets whatever checkout encloses it, which is
    // how a test fixture ends up making branches in orkestra itself. The temp
    // dir is outside any checkout, so a layer
    // that resolves its root at startup is the thing that has to say no.
    const outside = mkdtempSync(join(tmpdir(), "orkestra-not-a-repo-"))
    const result = await Effect.runPromise(
      Effect.either(
        Effect.flatMap(Vcs, (vcs) => vcs.createWorktree("t1")).pipe(
          Effect.provide(GitCliLayer(outside).pipe(Layer.provide(NodeProcessLayer))),
        ),
      ),
    )

    expect(result._tag).toBe("Left")
    if (result._tag === "Left") expect(result.left.op).toBe("find repository")
  })
})

/**
 * Real git, except that `check-attr` is handed a flag it rejects — the way a git older than
 * a flag the adapter passes would answer.
 */
const attributesRefused = Layer.effect(
  Process,
  Effect.map(Process, (real) => ({
    ...real,
    spawn: (spec: Parameters<typeof real.spawn>[0]) =>
      real.spawn(
        spec.args[0] === "check-attr" ? { ...spec, args: ["check-attr", "--no-such-flag"] } : spec,
      ),
  })),
).pipe(Layer.provide(NodeProcessLayer))

describe("a slice whose attributes git will not read", () => {
  it("is sent whole and uncollapsed, and the log says why", async () => {
    const logged: string[] = []
    const logger = Logger.make(({ message }) => {
      logged.push(String(message))
    })
    const files = await Effect.runPromise(
      Effect.scoped(
        Effect.flatMap(testRepo, (repo) =>
          Effect.gen(function* () {
            const vcs = yield* Vcs
            const worktree = yield* vcs.createWorktree("t1")
            writeFileSync(join(worktree.path, ".gitattributes"), "proof/** linguist-generated\n")
            mkdirSync(join(worktree.path, "proof"))
            writeFileSync(join(worktree.path, "proof", "shot.tsx"), "export const a = 1\n")
            yield* vcs.commitWork(worktree, "1-work")
            writeFileSync(join(worktree.path, "proof", "late.tsx"), "export const b = 2\n")
            const committed = yield* vcs.changes(ChangeRange.Branch({ worktree }))
            const uncommitted = yield* vcs.changes(ChangeRange.Uncommitted({ worktree }))
            return [...committed.files, ...uncommitted.files]
          }).pipe(
            Effect.provide(GitCliLayer(repo).pipe(Layer.provide(attributesRefused))),
            Effect.provide(Logger.replace(Logger.defaultLogger, logger)),
          ),
        ),
      ),
    )

    expect(files.map((f) => [f.path, f.omitted, f.hunks.length])).toEqual([
      [".gitattributes", undefined, 1],
      ["proof/shot.tsx", undefined, 1],
      ["proof/late.tsx", undefined, 1],
    ])
    expect(logged).toHaveLength(2)
    expect(logged[0]).toContain("changes sent uncollapsed: read attributes: git check-attr")
  })
})

describe("a checkout made on this machine", () => {
  it("is named as a local worktree while it is made, and made again where it went", async () => {
    const { seen, layer } = recordingPreparation()
    await Effect.runPromise(
      Effect.scoped(
        Effect.flatMap(testRepo, (repo) =>
          Effect.gen(function* () {
            const vcs = yield* Vcs
            const worktree = yield* vcs.createWorktree("t1")
            expect(seen).toEqual(["t1:Checkout"])
            // A checkout that is there is not made again, and names nothing.
            expect(yield* vcs.remakeCheckout("t1")).toBeUndefined()
            expect(seen).toEqual(["t1:Checkout"])
            rmSync(worktree.path, { recursive: true, force: true })
            expect(yield* vcs.remakeCheckout("t1")).toMatchObject({ path: worktree.path })
            expect(seen).toEqual(["t1:Checkout", "t1:Checkout"])
          }).pipe(
            Effect.provide(
              GitCliLayer(repo).pipe(Layer.provide(Layer.merge(NodeProcessLayer, layer))),
            ),
          ),
        ),
      ),
    )
  })
})

/** What `git status` and the index say about the host checkout. */
const hostState = (repo: string): readonly [string, string] => [
  gitIn(repo, "status", "--porcelain", "--untracked-files=all", "--", ".", ":!.orkestra"),
  gitIn(repo, "ls-files", "--stage"),
]

/** `body` against a fresh repository with no commits, under the plain git layer. */
const inUnborn = <A>(body: (repo: string) => Effect.Effect<A, unknown, Vcs>): Promise<A> =>
  Effect.runPromise(
    Effect.scoped(
      Effect.flatMap(unbornRepo, (repo) =>
        body(repo).pipe(Effect.provide(GitCliLayer(repo).pipe(Layer.provide(NodeProcessLayer)))),
      ),
    ),
  )

describe("a trak started in a repository with no commits", () => {
  it("makes the worktree off a new root commit and forks from the unborn branch", async () => {
    await inUnborn((repo) =>
      Effect.gen(function* () {
        const worktree = yield* (yield* Vcs).createWorktree("t1")
        const root = gitIn(repo, "rev-parse", "refs/heads/main")
        expect(existsSync(join(worktree.path, ".git"))).toBe(true)
        expect(worktree.base).toBe(root)
        expect(gitIn(repo, "rev-parse", "refs/orkestra/base/trak/t1")).toBe(root)
        expect(gitIn(repo, "symbolic-ref", "refs/orkestra/fork/trak/t1")).toBe("refs/heads/main")
      }),
    )
  }, 20_000)

  it("gives the host branch an empty root and leaves its index and untracked files alone", async () => {
    await inUnborn((repo) =>
      Effect.gen(function* () {
        const before = hostState(repo)
        yield* (yield* Vcs).createWorktree("t1")
        const emptyTree = gitIn(repo, "hash-object", "-t", "tree", "/dev/null")
        expect(gitIn(repo, "rev-parse", "main^{tree}")).toBe(emptyTree)
        expect(gitIn(repo, "rev-list", "--count", "main")).toBe("1")
        expect(hostState(repo)).toEqual(before)
        expect(before[0]).toContain("A  README.md")
        expect(before[0]).toContain("?? .gitignore")
      }),
    )
  }, 20_000)

  it("forks a second trak from the same root rather than making another", async () => {
    await inUnborn((repo) =>
      Effect.gen(function* () {
        const vcs = yield* Vcs
        const first = yield* vcs.createWorktree("t1")
        const second = yield* vcs.createWorktree("t2")
        expect(second.base).toBe(first.base)
        expect(gitIn(repo, "rev-list", "--count", "main")).toBe("1")
      }),
    )
  }, 20_000)
})

const notAsked = Effect.die("not asked of a sandbox already made")

/**
 * A runner whose one sandbox is a running repository at the trak's checkout path on this
 * machine: `transfer` runs git here against it, and `release` is counted in `released`.
 */
const sandboxHere = (released: Ref.Ref<number>): SandboxesShape => ({
  inUse: Effect.succeed(true),
  holds: () => Effect.succeed(true),
  placeOf: () => Effect.succeed(undefined),
  project: Effect.succeed(undefined),
  create: () => notAsked,
  status: () => Effect.succeed("running"),
  idOf: () => Effect.succeed(undefined),
  list: notAsked,
  release: () => Ref.update(released, (n) => n + 1),
  kill: () => notAsked,
  expose: () => notAsked,
  reach: () => notAsked,
  healthThrough: () => notAsked,
  transfer: (_trak, op, cwd, path, args) =>
    Effect.try({
      try: () => {
        execFileSync("git", args(path), { cwd, stdio: "pipe" })
      },
      catch: (cause) => new GitFailed({ op, reason: String(cause) }),
    }),
  retried: () => notAsked,
  place: () => notAsked,
  write: () => notAsked,
  collect: () => notAsked,
  moveOut: () => notAsked,
  readInside: () => notAsked,
  stats: () => notAsked,
  copyHomeBack: () => notAsked,
  copyHomeIn: () => notAsked,
  awake: () => Effect.succeed(0),
  lost: () => notAsked,
  resuming: () => Effect.succeed(false),
  remakeWith: () => notAsked,
  stopIdleUnder: () => notAsked,
  waitingBy: () => notAsked,
  rebuild: () => notAsked,
  rebuildOf: () => notAsked,
  leftBehindTo: () => Effect.void,
  asWork: (work) => work,
  shell: () => notAsked,
})

/** What the adapter answers of an unborn sandbox in `repo`, its releases counted in `released`. */
const onUnbornSandbox = (repo: string, released: Ref.Ref<number>) =>
  Effect.gen(function* () {
    const path = unbornSandbox(repo, "t1")
    const base = CommitSha.make(gitIn(repo, "rev-parse", "main"))
    const worktree = { path: WorktreePath.make(path), branch: branchFor("t1"), base }
    const vcs = yield* Vcs
    const commit = yield* Effect.flip(vcs.commitWork(worktree, "1-work"))
    expect(commit.unborn).toBe(true)
    expect(commit.op).toBe("commit")
    expect(commit.reason).toContain("has no commit checked out")
    expect(commit.reason).not.toContain("exited 128")

    expect(yield* vcs.carryOut("t1")).toBe("unborn")
    expect(gitIn(repo, "for-each-ref", "refs/orkestra/carried/")).toBe("")
    expect(gitIn(path, "status", "--porcelain")).toBe("?? README.md")

    const kept = KeptWork.At({ head: base })
    yield* vcs.removeWorktree(worktree, Removal.Reach({ kept }))
    expect(yield* Ref.get(released)).toBe(1)
  })

describe("a sandbox holding the trak's branch while its HEAD is unborn", () => {
  it("reports the unborn HEAD to a commit, carries nothing out, and is removed", async () => {
    expect.hasAssertions()
    const released = Effect.runSync(Ref.make(0))
    const sandboxed = Layer.merge(NodeProcessLayer, Layer.succeed(Sandboxes, sandboxHere(released)))
    await Effect.runPromise(
      Effect.scoped(
        Effect.flatMap(testRepo, (repo) =>
          onUnbornSandbox(repo, released).pipe(
            Effect.provide(GitCliLayer(repo).pipe(Layer.provide(sandboxed))),
          ),
        ),
      ),
    )
  }, 20_000)
})

describe("a commit whose trak has no sandbox", () => {
  it("fails marked absent, naming what is gone, with nothing read off this machine's branch", async () => {
    expect.hasAssertions()
    const released = Effect.runSync(Ref.make(0))
    const gone: SandboxesShape = {
      ...sandboxHere(released),
      status: () => Effect.succeed("absent"),
      lost: () => Effect.void,
    }
    const sandboxed = Layer.merge(NodeProcessLayer, Layer.succeed(Sandboxes, gone))
    await Effect.runPromise(
      Effect.scoped(
        Effect.flatMap(testRepo, (repo) =>
          Effect.gen(function* () {
            const base = CommitSha.make(gitIn(repo, "rev-parse", "main"))
            const path = WorktreePath.make(join(repo, "gone"))
            const worktree = { path, branch: branchFor("t1"), base }
            const commit = yield* Effect.flip((yield* Vcs).commitWork(worktree, "1-work"))
            expect(commit).toMatchObject({ op: "commit work", absent: true })
            expect(commit.reason).toBe(
              "t1 has no sandbox, so whatever it held past this machine's trak/t1 at nothing is gone and nothing was committed",
            )
          }).pipe(Effect.provide(GitCliLayer(repo).pipe(Layer.provide(sandboxed)))),
        ),
      ),
    )
  }, 20_000)
})

/**
 * `body` over the real adapter and a sandbox at `t1`'s checkout path, as `make` leaves that
 * directory — inside the project's own repository, which git would find by walking up.
 */
const onSandbox = (
  make: (path: string) => void,
  body: (at: {
    readonly repo: string
    readonly worktree: Worktree
    readonly released: Ref.Ref<number>
  }) => Effect.Effect<void, unknown, Vcs>,
): Promise<void> => {
  const released = Effect.runSync(Ref.make(0))
  const sandboxed = Layer.merge(NodeProcessLayer, Layer.succeed(Sandboxes, sandboxHere(released)))
  return Effect.runPromise(
    Effect.scoped(
      Effect.flatMap(testRepo, (repo) => {
        const path = worktreePathFor(repo, "t1")
        mkdirSync(path, { recursive: true })
        make(path)
        const base = CommitSha.make(gitIn(repo, "rev-parse", "main"))
        const worktree = { path: WorktreePath.make(path), branch: branchFor("t1"), base }
        return body({ repo, worktree, released }).pipe(
          Effect.provide(GitCliLayer(repo).pipe(Layer.provide(sandboxed))),
        )
      }),
    ),
  )
}

const noted = (path: string): void => {
  writeFileSync(join(path, "notes.md"), "left here\n")
}

/** A checkout whose `.git` is there and names a repository git cannot find. */
const damaged = (path: string): void => {
  writeFileSync(join(path, ".git"), "gitdir: /nowhere/repository\n")
}

/** Git's own failure. What follows `fatal:` differs between git versions for one damaged `.git`. */
const GIT_EXITED = /exited 128: fatal: /

describe("a sandbox whose checkout has no git repository", () => {
  it("is reported as that to a commit, a status and a carry, its files left alone", async () => {
    expect.hasAssertions()
    await onSandbox(noted, ({ repo, worktree }) =>
      Effect.gen(function* () {
        const vcs = yield* Vcs
        const commit = yield* Effect.flip(vcs.commitWork(worktree, "1-work"))
        expect(commit).toMatchObject({ op: "commit", noRepository: true })
        expect(commit.reason).toContain("has no git repository, so nothing was committed")
        expect(yield* Effect.flip(vcs.dirty(worktree))).toMatchObject({ noRepository: true })
        expect(yield* Effect.flip(vcs.carryOut("t1"))).toMatchObject({ noRepository: true })
        expect(readFileSync(join(worktree.path, "notes.md"), "utf8")).toBe("left here\n")
        expect(gitIn(repo, "rev-list", "--count", "--all")).toBe("1")
      }),
    )
  }, 20_000)

  it("is reported as that where the checkout's directory is empty", async () => {
    expect.hasAssertions()
    await onSandbox(
      () => undefined,
      ({ worktree }) =>
        Effect.gen(function* () {
          const commit = yield* Effect.flip((yield* Vcs).commitWork(worktree, "1-work"))
          expect(commit.noRepository).toBe(true)
        }),
    )
  }, 20_000)

  it("is not what a `.git` git cannot read is reported as, though git exits 128 on both", async () => {
    expect.hasAssertions()
    await onSandbox(damaged, ({ worktree }) =>
      Effect.gen(function* () {
        const vcs = yield* Vcs
        const commit = yield* Effect.flip(vcs.commitWork(worktree, "1-work"))
        const status = yield* Effect.flip(vcs.dirty(worktree))
        const carry = yield* Effect.flip(vcs.carryOut("t1"))
        expect(commit.reason).toMatch(GIT_EXITED)
        expect(status.reason).toMatch(GIT_EXITED)
        expect(carry.reason).toMatch(GIT_EXITED)
        const marked = [commit.noRepository, status.noRepository, carry.noRepository]
        expect(marked).toEqual([undefined, undefined, undefined])
      }),
    )
  }, 20_000)

  it("is released where this machine's branch is at the last commit", async () => {
    expect.hasAssertions()
    await onSandbox(noted, ({ repo, worktree, released }) =>
      Effect.gen(function* () {
        gitIn(repo, "branch", worktree.branch, "main")
        const vcs = yield* Vcs
        const kept = KeptWork.At({ head: worktree.base })
        expect((yield* vcs.removalFor(worktree, kept))._tag).toBe("Held")
        yield* vcs.removeWorktree(worktree, Removal.Reach({ kept }))
        expect(yield* Ref.get(released)).toBe(1)
      }),
    )
  }, 20_000)

  it("is kept, its removal marked, where this machine has no such branch", async () => {
    expect.hasAssertions()
    await onSandbox(noted, ({ worktree, released }) =>
      Effect.gen(function* () {
        const vcs = yield* Vcs
        const kept = KeptWork.At({ head: worktree.base })
        const refused = yield* Effect.flip(vcs.removeWorktree(worktree, Removal.Reach({ kept })))
        expect(refused).toMatchObject({ noRepository: true })
        expect(refused.reason).toContain("The sandbox is kept")
        expect(yield* Ref.get(released)).toBe(0)
      }),
    )
  }, 20_000)
})

describe("whether the trak's branch holds a commit", () => {
  it("is no where there is no branch or no such commit, and yes for a commit behind its tip", async () => {
    expect.hasAssertions()
    await onSandbox(noted, ({ repo, worktree }) =>
      Effect.gen(function* () {
        const vcs = yield* Vcs
        expect(yield* vcs.branchHolds("t1", worktree.base)).toBe(false)
        gitIn(repo, "commit", "--quiet", "--allow-empty", "-m", "later")
        gitIn(repo, "branch", worktree.branch, "main")
        expect(yield* vcs.branchHolds("t1", worktree.base)).toBe(true)
        expect(yield* vcs.branchHolds("t1", CommitSha.make("c".repeat(40)))).toBe(false)
      }),
    )
  }, 20_000)
})
