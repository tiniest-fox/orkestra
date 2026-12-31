// What the git adapter makes of asking `origin` whether it holds a branch: the answer, a
// refusal, and an `origin` that accepts the connection and never answers. Asked through
// `deleteBranch`, whose first remote command is that question.

import { join } from "node:path"
import { Effect, Fiber, Layer, Option } from "effect"
import { describe, expect, it } from "vitest"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Process, type ProcessSpec } from "../../src/agent/ports/process.js"
import { GitCliLayer } from "../../src/vcs/adapters/git-cli.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import type { GitFailed } from "../../src/vcs/types/errors.js"
import { BranchName, CommitSha, WorktreePath } from "../../src/vcs/types/worktree.js"
import { gatedClock } from "../support/clock.js"
import { addOrigin, git, type Origin } from "../support/git.js"
import { silentOrigin } from "../support/silent-origin.js"
import { testRepo } from "../support/vcs-fixture.js"

const TWO_MINUTES = 120_000
const BRANCH = BranchName.make("trak/t1")

interface Spawn {
  readonly spec: ProcessSpec
  readonly pid: number
}

/** `body` over the git adapter in a repository with an `origin`, and every process it spawned. */
const withOrigin = (
  body: (at: {
    readonly repo: string
    readonly from: Origin
    readonly spawns: readonly Spawn[]
    readonly remove: Effect.Effect<void, GitFailed>
  }) => Effect.Effect<void>,
): Promise<void> =>
  Effect.gen(function* () {
    const repo = yield* testRepo
    const from = addOrigin(repo)
    const spawns: Spawn[] = []
    const recording = Layer.effect(
      Process,
      Effect.map(Process, (real) => ({
        ...real,
        spawn: (spec: ProcessSpec) =>
          Effect.tap(real.spawn(spec), ({ pid }) => Effect.sync(() => spawns.push({ spec, pid }))),
      })),
    ).pipe(Layer.provide(NodeProcessLayer))
    yield* Effect.gen(function* () {
      const vcs = yield* Vcs
      const base = CommitSha.make(git(repo, "rev-parse", "main"))
      const worktree = { path: WorktreePath.make(join(repo, "gone")), branch: BRANCH, base }
      yield* body({ repo, from, spawns, remove: vcs.deleteBranch(worktree) })
    }).pipe(Effect.provide(GitCliLayer(repo).pipe(Layer.provide(recording))))
  }).pipe(Effect.scoped, Effect.runPromise)

const asked = (spawns: readonly Spawn[]) => spawns.filter((s) => s.spec.args[0] === "ls-remote")
const pushes = (spawns: readonly Spawn[]) => spawns.filter((s) => s.spec.args[0] === "push")

/** Whether anything is left in the process group `pid` leads. */
const groupAlive = (pid: number): boolean => {
  try {
    process.kill(-pid, 0)
    return true
  } catch {
    return false
  }
}

describe("asking origin whether it holds a branch", () => {
  it("fails at 2 minutes and not before where origin never answers, git killed and nothing deleted", async () => {
    expect.hasAssertions()
    const clock = gatedClock(TWO_MINUTES)
    await withOrigin(({ repo, spawns, remove }) =>
      Effect.gen(function* () {
        const silent = yield* silentOrigin
        git(repo, "remote", "set-url", "origin", silent.url)
        const removing = yield* Effect.fork(Effect.withClock(Effect.either(remove), clock.clock))
        yield* silent.reached
        const [question] = asked(spawns)
        if (question === undefined) throw new Error("origin was not asked")
        expect(Option.isNone(yield* Fiber.poll(removing))).toBe(true)
        expect(groupAlive(question.pid)).toBe(true)

        clock.elapse()
        expect(yield* Fiber.join(removing)).toMatchObject({
          _tag: "Left",
          left: {
            _tag: "GitFailed",
            op: "read origin branch",
            reason: `git ls-remote --exit-code origin refs/heads/${BRANCH} had no answer from the remote after 2m`,
          },
        })
        expect(groupAlive(question.pid)).toBe(false)
        expect(question.spec.env).toMatchObject({ GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "" })
        expect(pushes(spawns)).toEqual([])
      }).pipe(Effect.scoped),
    )
  }, 20_000)

  it("deletes a branch origin holds", async () => {
    expect.hasAssertions()
    await withOrigin(({ from, spawns, remove }) =>
      Effect.gen(function* () {
        git(from.elsewhere, "push", "--quiet", "origin", `main:${BRANCH}`)
        yield* Effect.orDie(remove)
        expect(pushes(spawns)).toHaveLength(1)
        expect(git(from.origin, "branch", "--list", BRANCH)).toBe("")
      }),
    )
  }, 20_000)

  it("has nothing to delete where origin lacks the branch", async () => {
    expect.hasAssertions()
    await withOrigin(({ spawns, remove }) =>
      Effect.gen(function* () {
        yield* Effect.orDie(remove)
        expect(asked(spawns)).toHaveLength(1)
        expect(pushes(spawns)).toEqual([])
      }),
    )
  }, 20_000)

  it("fails with git's own account where the remote refuses", async () => {
    expect.hasAssertions()
    await withOrigin(({ repo, spawns, remove }) =>
      Effect.gen(function* () {
        git(repo, "remote", "set-url", "origin", join(repo, "no-such-remote.git"))
        const refused = yield* Effect.orDie(Effect.flip(remove))
        expect(refused).toMatchObject({ _tag: "GitFailed", op: "read origin branch" })
        expect(refused.reason).toContain("exited 128")
        expect(pushes(spawns)).toEqual([])
      }),
    )
  }, 20_000)
})
