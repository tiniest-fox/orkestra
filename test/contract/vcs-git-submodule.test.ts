// A repository with a submodule, against real git: a child's bump to the submodule merged
// into its parent's checkout has to survive the parent's next step commit, whose
// `git add -A` stages a gitlink at whatever commit the submodule's checkout holds.
//
// The merge in a parent's sandbox runs the same `mergeIntoCheckout` as the `Checkout`
// destination here, with git routed into the sandbox, and a commit in a sandbox runs the
// same `git add -A` as the one here — so these cases are what both paths do.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Either, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { GitCliLayer } from "../../src/vcs/adapters/git-cli.js"
import { Vcs, type VcsShape } from "../../src/vcs/ports/vcs.js"
import type { GitFailed } from "../../src/vcs/types/errors.js"
import { MergeInto, type Worktree } from "../../src/vcs/types/worktree.js"
import { git } from "../support/git.js"
import { testRepo } from "../support/vcs-fixture.js"

const TIMEOUT_MS = 20_000

/** Git's own refusal to clone over `file://` into a submodule, lifted for the fixture only. */
const FILE_ALLOWED = ["-c", "protocol.file.allow=always"]

/** An identity for commits inside a submodule's checkout, which has no config of its own. */
const AS = ["-c", "user.name=Test", "-c", "user.email=test@example.com"]

interface Subject {
  readonly repo: string
  readonly vcs: VcsShape
  /** The two commits the submodule's own repository holds, oldest first. */
  readonly a: string
  readonly b: string
  readonly run: <A>(effect: Effect.Effect<A, GitFailed>) => Promise<A>
}

/**
 * A repository whose `main` has submodule `pub` at commit `a` of a repository beside it,
 * which also holds `b`, and the git adapter pointed at it.
 */
const withSubmodule = (body: (s: Subject) => Promise<void>): Promise<void> =>
  Effect.runPromise(
    Effect.scoped(
      Effect.flatMap(testRepo, (repo) =>
        Effect.flatMap(Vcs, (vcs) =>
          Effect.promise(async () => {
            const sub = mkdtempSync(join(tmpdir(), "orkestra-submodule-"))
            try {
              git(sub, "init", "--quiet", "--initial-branch=main")
              git(sub, ...AS, "commit", "--quiet", "--allow-empty", "-m", "a")
              const a = git(sub, "rev-parse", "HEAD")
              git(sub, ...AS, "commit", "--quiet", "--allow-empty", "-m", "b")
              const b = git(sub, "rev-parse", "HEAD")
              git(repo, ...FILE_ALLOWED, "submodule", "add", "--quiet", sub, "pub")
              git(join(repo, "pub"), "checkout", "--quiet", a)
              git(repo, "add", "-A")
              git(repo, "commit", "--quiet", "-m", "add pub at a")
              await body({
                repo,
                vcs,
                a,
                b,
                run: (effect) => Effect.runPromise(Effect.timeout(effect, `${TIMEOUT_MS} millis`)),
              })
            } finally {
              rmSync(sub, { recursive: true, force: true })
            }
          }),
        ).pipe(Effect.provide(GitCliLayer(repo).pipe(Layer.provide(NodeProcessLayer)))),
      ),
    ),
  )

/** The submodule's checkout in `worktree`, cloned the way an agent step would. */
const populate = (worktree: Worktree): void => {
  git(worktree.path, ...FILE_ALLOWED, "submodule", "update", "--init", "--quiet")
}

/** `pub` in `worktree`'s checkout moved to `sha`, as a step bumping it would. */
const bump = (worktree: Worktree, sha: string): void => {
  git(join(worktree.path, "pub"), "checkout", "--quiet", sha)
}

/** The gitlink `ref`'s tree records for `pub`. */
const gitlinkAt = (cwd: string, ref: string): string => git(cwd, "rev-parse", `${ref}:pub`)

/** A parent and a child off it, each with `pub` checked out, and the child's bump to `b` committed. */
const childBumped = async ({ vcs, run, b }: Subject) => {
  const parent = await run(vcs.createWorktree("parent"))
  const child = await run(vcs.createWorktree("child", parent.branch))
  populate(parent)
  populate(child)
  bump(child, b)
  await run(vcs.commitWork(child, "bump pub"))
  return { parent, child }
}

describe("a submodule bump merged into a trak's checkout", () => {
  it("survives the parent's next step commit of an unrelated file", async () => {
    await withSubmodule(async (s) => {
      const { parent, child } = await childBumped(s)
      expect(gitlinkAt(s.repo, child.branch)).toBe(s.b)

      const outcome = await s.run(
        s.vcs.merge(MergeInto.Checkout({ worktree: parent }), child.branch, "join child"),
      )
      expect(outcome._tag).toBe("Merged")
      expect(git(join(parent.path, "pub"), "rev-parse", "HEAD")).toBe(s.b)

      writeFileSync(join(parent.path, "notes.md"), "the parent's own step\n")
      await s.run(s.vcs.commitWork(parent, "the parent's step"))

      expect(git(parent.path, "show", "--name-only", "--format=", "HEAD")).toBe("notes.md")
      expect(gitlinkAt(s.repo, parent.branch)).toBe(s.b)
    })
  })

  it("survives the next step commit where the submodule is configured not to update", async () => {
    await withSubmodule(async (s) => {
      const { parent, child } = await childBumped(s)
      // `update = none` makes a plain `submodule update` skip it and exit 0. Set after the
      // checkouts are populated, which the same setting would skip too.
      git(s.repo, "config", "submodule.pub.update", "none")

      await s.run(s.vcs.merge(MergeInto.Checkout({ worktree: parent }), child.branch, "join child"))
      writeFileSync(join(parent.path, "notes.md"), "the parent's own step\n")
      await s.run(s.vcs.commitWork(parent, "the parent's step"))

      expect(gitlinkAt(s.repo, parent.branch)).toBe(s.b)
    })
  })

  it("is checked out again by a re-run, which reports the same merge", async () => {
    await withSubmodule(async (s) => {
      const { parent, child } = await childBumped(s)
      const into = MergeInto.Checkout({ worktree: parent })
      const first = await s.run(s.vcs.merge(into, child.branch, "join child"))
      // A first run that merged and then could not update the submodule.
      bump(parent, s.a)

      const second = await s.run(s.vcs.merge(into, child.branch, "join child"))

      expect(second).toEqual(first)
      expect(git(join(parent.path, "pub"), "rev-parse", "HEAD")).toBe(s.b)
    })
  })

  it("fails the merge, naming the submodule, where its commit cannot be fetched", async () => {
    await withSubmodule(async (s) => {
      const parent = await s.run(s.vcs.createWorktree("parent"))
      const child = await s.run(s.vcs.createWorktree("child", parent.branch))
      populate(parent)
      populate(child)
      // A commit only the child's own clone of the submodule holds.
      git(join(child.path, "pub"), ...AS, "commit", "--quiet", "--allow-empty", "-m", "local")
      await s.run(s.vcs.commitWork(child, "bump pub to a commit nobody else has"))

      const outcome = await Effect.runPromise(
        Effect.either(
          s.vcs.merge(MergeInto.Checkout({ worktree: parent }), child.branch, "join child"),
        ),
      )

      expect(Either.isLeft(outcome)).toBe(true)
      if (Either.isLeft(outcome)) {
        expect(outcome.left.op).toBe("update merged submodules")
        expect(outcome.left.reason).toContain("pub")
      }
    })
  })

  it("leaves a submodule the parent never checked out unpopulated", async () => {
    await withSubmodule(async (s) => {
      const parent = await s.run(s.vcs.createWorktree("parent"))
      const child = await s.run(s.vcs.createWorktree("child", parent.branch))
      populate(child)
      bump(child, s.b)
      await s.run(s.vcs.commitWork(child, "bump pub"))

      await s.run(s.vcs.merge(MergeInto.Checkout({ worktree: parent }), child.branch, "join"))
      writeFileSync(join(parent.path, "notes.md"), "the parent's own step\n")
      await s.run(s.vcs.commitWork(parent, "the parent's step"))

      expect(git(parent.path, "submodule", "status", "--", "pub").startsWith("-")).toBe(true)
      expect(gitlinkAt(s.repo, parent.branch)).toBe(s.b)
    })
  })

  it("leaves the host's submodule checkout where the human had it", async () => {
    await withSubmodule(async (s) => {
      const child = await s.run(s.vcs.createWorktree("child"))
      populate(child)
      bump(child, s.b)
      await s.run(s.vcs.commitWork(child, "bump pub"))

      await s.run(s.vcs.merge(MergeInto.Host(), child.branch, "merge the trak"))

      expect(gitlinkAt(s.repo, "HEAD")).toBe(s.b)
      expect(git(join(s.repo, "pub"), "rev-parse", "HEAD")).toBe(s.a)
    })
  })
})

describe("a step that bumps a submodule itself", () => {
  it("commits the new gitlink", async () => {
    await withSubmodule(async (s) => {
      const worktree = await s.run(s.vcs.createWorktree("t1"))
      populate(worktree)
      bump(worktree, s.b)

      await s.run(s.vcs.commitWork(worktree, "bump pub"))

      expect(gitlinkAt(s.repo, worktree.branch)).toBe(s.b)
    })
  })
})
