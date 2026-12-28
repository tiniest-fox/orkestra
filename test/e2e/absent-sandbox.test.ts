// A trak whose sandbox is gone — a person landed its work by hand after the engine's merge
// failed, and the sandbox and the trak's branch went with it. Its archive carries on to the
// removal where the target branch already holds the log's last commit, and fails with what
// is gone where it does not; a step's commit on a running trak fails as it always has.
//
// The `Vcs` is the flow's fake, its commit failing as the git adapter's does with no
// sandbox — that the adapter answers so is `vcs-git.test.ts`.

import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import { MergeInto, type Worktree } from "../../src/vcs/types/worktree.js"
import { Events } from "../../src/workflow/domain/event.js"
import type { TrakId } from "../../src/workflow/domain/trak.js"
import { Store } from "../../src/workflow/ports/store.js"
import { advance } from "../../src/workflow/runtime.js"
import { composer, runFlowWithAgentLog, step } from "../support/flow.js"
import { worktreeOf } from "../support/git.js"
import { act, create, human, logTags } from "../support/scenario.js"
import { seedLog } from "../support/seed.js"
import { reply } from "../support/scripted-agent.js"

/** What the git adapter's commit fails with where the trak has no sandbox. */
const ABSENT = new GitFailed({
  op: "commit work",
  reason: "has no sandbox, so whatever it held past this machine's branch is gone",
  absent: true,
})

const turns = [composer("work"), step(1, "work", reply.artifact("done"))]

/** `work` over the flow's own `Vcs`, its every commit failing as an absent sandbox's does. */
const absentCommits = <A, E, R>(work: Effect.Effect<A, E, R>) =>
  Effect.flatMap(Vcs, (vcs) =>
    Effect.provideService(work, Vcs, { ...vcs, commitWork: () => Effect.fail(ABSENT) }),
  )

/** `work` over the flow's own `Vcs`, its every merge refused. */
const mergeRefused = <A, E, R>(work: Effect.Effect<A, E, R>) =>
  Effect.flatMap(Vcs, (vcs) =>
    Effect.provideService(work, Vcs, {
      ...vcs,
      merge: () => Effect.fail(new GitFailed({ op: "merge", reason: "the host is dirty" })),
    }),
  )

/**
 * A trak whose one step wrote a file and was approved, whose merge then failed: `Failed`,
 * its work committed on its branch and nothing run since.
 */
const failedAtMerge = (id: TrakId) =>
  Effect.gen(function* () {
    const worktree = worktreeOf(yield* create(id, "x"))
    yield* act(id, 0, human.approve())
    writeFileSync(join(worktree.path, "flag.ts"), "export const json = true\n")
    expect((yield* act(id, 1, human.approve())).state._tag).toBe("Finished")
    const failed = yield* mergeRefused(advance(id, Events.merged()))
    expect(failed.state).toMatchObject({ _tag: "Failed", kind: "merge" })
    return worktree
  })

/** A person lands the trak's branch on the host by hand, and its branch is deleted. */
const landedByHand = (id: TrakId, worktree: Worktree) =>
  Effect.gen(function* () {
    const vcs = yield* Vcs
    yield* vcs.merge(MergeInto.Host(), worktree.branch, "landed by hand")
    yield* vcs.deleteBranch(worktree)
    expect(yield* vcs.hasBranch(id)).toBe(false)
  }).pipe(Effect.orDie)

describe("archiving a trak with no sandbox", () => {
  it("ends Abandoned where its target branch holds its last commit, its branch gone", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const worktree = yield* failedAtMerge(id)
        yield* landedByHand(id, worktree)
        const archived = yield* absentCommits(advance(id, Events.abandoned("archived")))
        expect(archived.state._tag).toBe("Abandoned")
        expect((yield* logTags(id)).slice(-3)).toEqual([
          "Abandoned",
          "WorkCommitted",
          "WorktreeRemoved",
        ])
      }),
    )
  })

  it("ends Abandoned past a failed seed that killed a turn, whose files went with the sandbox", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const worktree = yield* failedAtMerge(id)
        yield* landedByHand(id, worktree)
        const killed = Events.seedFailed("no space", undefined, { step: 1 })
        yield* seedLog(yield* Store, id, [killed])
        const archived = yield* absentCommits(advance(id, Events.abandoned("archived")))
        expect(archived.state._tag).toBe("Abandoned")
      }),
    )
  })

  it("fails with what is gone where its target branch does not hold its last commit", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        yield* failedAtMerge(id)
        const archived = yield* absentCommits(advance(id, Events.abandoned("archived")))
        expect(archived.state).toMatchObject({
          _tag: "Failed",
          kind: "archive",
          error: `commit work: ${ABSENT.reason}`,
        })
      }),
    )
  })

  it("succeeds on a retry once the work is landed", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const worktree = yield* failedAtMerge(id)
        const failed = yield* absentCommits(advance(id, Events.abandoned("archived")))
        expect(failed.state).toMatchObject({ _tag: "Failed", kind: "archive" })
        yield* landedByHand(id, worktree)
        const retried = yield* absentCommits(advance(id, Events.restarted(undefined)))
        expect(retried.state._tag).toBe("Abandoned")
      }),
    )
  })
})

describe("a step's commit on a running trak with no sandbox", () => {
  it("fails the trak with what is gone, as it always has", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      absentCommits(
        Effect.gen(function* () {
          yield* create(id, "x")
          yield* act(id, 0, human.approve())
          const failed = yield* act(id, 1, human.approve())
          expect(failed.state).toMatchObject({
            _tag: "Failed",
            error: `commit work: ${ABSENT.reason}`,
          })
        }),
      ),
    )
  })
})
