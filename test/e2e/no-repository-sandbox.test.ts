// A sandbox that answers and whose checkout has no git repository. A drop finishes, and
// releases the sandbox, where nothing ran since the log's last commit and that commit is held
// outside the sandbox; anywhere else it fails with what may be lost. A Rebuild makes the
// sandbox again from the trak's branch, without its files.
//
// The `Vcs` is the flow's fake, answering as the git adapter does on such a sandbox — that
// the adapter answers so is `vcs-git.test.ts`.

import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { Effect, Logger, Ref } from "effect"
import { describe, expect, it } from "vitest"
import { Sandboxes, type Rebuild } from "../../src/vcs/ports/sandboxes.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import { MergeInto, Removal, type Worktree } from "../../src/vcs/types/worktree.js"
import { NoSandboxesLayer } from "../../src/workflow/adapters/sandboxes-none.js"
import { Events } from "../../src/workflow/domain/event.js"
import type { Trak, TrakId } from "../../src/workflow/domain/trak.js"
import { Store } from "../../src/workflow/ports/store.js"
import { advance, renewSandbox } from "../../src/workflow/runtime.js"
import { composer, runFlowWithAgentLog, step } from "../support/flow.js"
import { worktreeOf } from "../support/git.js"
import { act, create, human, logTags } from "../support/scenario.js"
import { seedLog } from "../support/seed.js"
import { reply } from "../support/scripted-agent.js"

const failing = (op: string) =>
  new GitFailed({
    op,
    reason: "the sandbox's checkout has no git repository",
    noRepository: true,
  })

const turns = [composer("work"), step(1, "work", reply.artifact("done"))]

/**
 * `work` over the flow's own `Vcs`, its trak in a sandbox whose checkout has no repository.
 * The removal judges as the adapter does — this machine's branch tip against the last
 * commit, and a last fetch that fails — and each release is counted in `released`.
 */
const bare =
  (released: Ref.Ref<number>) =>
  <A, E, R>(work: Effect.Effect<A, E, R>) =>
    Effect.flatMap(Vcs, (vcs) =>
      Effect.provideService(work, Vcs, {
        ...vcs,
        commitWork: () => Effect.fail(failing("commit")),
        removalFor: (worktree, kept) =>
          Effect.map(vcs.branchTip(worktree.branch.replace("trak/", "")), (tip) =>
            kept._tag === "At" && tip === kept.head
              ? Removal.Held({ why: "this machine holds it" })
              : Removal.Reach({ kept }),
          ),
        removeWorktree: (worktree, removal) =>
          removal._tag === "Reach"
            ? Effect.fail(failing("fetch trak branch"))
            : Effect.zipRight(
                Ref.update(released, (n) => n + 1),
                vcs.removeWorktree(worktree, removal),
              ),
      }),
    )

/** A trak whose one step wrote a file and was approved, whose merge then failed. */
const failedAtMerge = (id: TrakId) =>
  Effect.gen(function* () {
    const worktree = worktreeOf(yield* create(id, "x"))
    yield* act(id, 0, human.approve())
    writeFileSync(join(worktree.path, "flag.ts"), "export const json = true\n")
    yield* act(id, 1, human.approve())
    const vcs = yield* Vcs
    const failed = yield* Effect.provideService(advance(id, Events.merged()), Vcs, {
      ...vcs,
      merge: () => Effect.fail(new GitFailed({ op: "merge", reason: "the host is dirty" })),
    })
    expect(failed.state).toMatchObject({ _tag: "Failed", kind: "merge" })
    return worktree
  })

/** A trak whose first commit kept nothing: its last commit is its base. */
const committedNothing = (id: TrakId) =>
  Effect.gen(function* () {
    const worktree = worktreeOf(yield* create(id, "x"))
    const store = yield* Store
    const after = (yield* store.events(id)).length
    yield* store.append(id, [Events.workCommitted(undefined)], { after })
    return worktree
  })

const branchGone = (worktree: Worktree) =>
  Effect.flatMap(Vcs, (vcs) => vcs.deleteBranch(worktree)).pipe(Effect.orDie)

const landedByHand = (worktree: Worktree) =>
  Effect.flatMap(Vcs, (vcs) => vcs.merge(MergeInto.Host(), worktree.branch, "landed by hand")).pipe(
    Effect.orDie,
  )

const lastCommit = (id: TrakId) =>
  Effect.map(
    Effect.flatMap(Store, (store) => store.events(id)),
    (events) => {
      const event = events.findLast((e) => e._tag === "WorkCommitted")
      return event?._tag === "WorkCommitted" ? event.sha : undefined
    },
  )

const unread = () => Effect.fail(new GitFailed({ op: "read", reason: "disk is gone" }))

const archive = (id: TrakId, released: Ref.Ref<number>) =>
  bare(released)(advance(id, Events.abandoned("archived")))

/** What a failed archive says, and nothing for a trak that is anywhere else. */
const archiveError = ({ state }: Trak): string =>
  state._tag === "Failed" && state.kind === "archive" ? state.error : ""

describe("archiving a trak whose sandbox's checkout has no git repository", () => {
  it("ends Abandoned, the sandbox released, where this machine holds the last commit", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const released = yield* Ref.make(0)
        yield* failedAtMerge(id)
        expect((yield* archive(id, released)).state._tag).toBe("Abandoned")
        expect(yield* Ref.get(released)).toBe(1)
        expect((yield* logTags(id)).slice(-3)).toEqual([
          "Abandoned",
          "WorkCommitted",
          "WorktreeRemoved",
        ])
      }),
    )
  })

  it("ends Abandoned, the sandbox released, where only the target branch holds it", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const released = yield* Ref.make(0)
        const worktree = yield* failedAtMerge(id)
        yield* landedByHand(worktree)
        yield* branchGone(worktree)
        expect((yield* archive(id, released)).state._tag).toBe("Abandoned")
        expect(yield* Ref.get(released)).toBe(1)
      }),
    )
  })

  it("ends Abandoned where nothing was committed, on the trak's base", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const released = yield* Ref.make(0)
        yield* branchGone(yield* committedNothing(id))
        expect((yield* archive(id, released)).state._tag).toBe("Abandoned")
        expect(yield* Ref.get(released)).toBe(1)
        expect(yield* lastCommit(id)).toBeUndefined()
      }),
    )
  })

  it("ends Abandoned on the Restart of an archive that failed on git's own error", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const released = yield* Ref.make(0)
        yield* failedAtMerge(id)
        const vcs = yield* Vcs
        const reason = "git add -A && commit exited 128: fatal: not a git repository"
        const failed = yield* Effect.provideService(
          advance(id, Events.abandoned("archived")),
          Vcs,
          {
            ...vcs,
            commitWork: () => Effect.fail(new GitFailed({ op: "commit", reason })),
          },
        )
        expect(failed.state).toMatchObject({ _tag: "Failed", kind: "archive" })
        const retried = yield* bare(released)(advance(id, Events.restarted(undefined)))
        expect(retried.state._tag).toBe("Abandoned")
        expect(yield* Ref.get(released)).toBe(1)
      }),
    )
  })
})

describe("an archive that could lose work in a checkout with no git repository", () => {
  it("fails naming what ran since the last commit, the sandbox kept", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const released = yield* Ref.make(0)
        yield* create(id, "x")
        const archived = yield* archive(id, released)
        expect(archiveError(archived)).toMatch(
          /has no git repository, and ComposerReturned ran with nothing committed.* may be lost/,
        )
        expect(yield* Ref.get(released)).toBe(0)
      }),
    )
  })

  it("fails naming the commit neither branch holds, the sandbox kept", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const released = yield* Ref.make(0)
        const worktree = yield* failedAtMerge(id)
        const head = String(yield* lastCommit(id))
        yield* branchGone(worktree)
        const archived = yield* archive(id, released)
        expect(archiveError(archived)).toMatch(
          new RegExp(`has no git repository, and neither .* hold ${head},.* may be lost`),
        )
        expect(yield* Ref.get(released)).toBe(0)
      }),
    )
  })

  it("fails where neither branch could be read, the sandbox kept", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const released = yield* Ref.make(0)
        yield* failedAtMerge(id)
        const vcs = yield* Vcs
        const archived = yield* Effect.provideService(archive(id, released), Vcs, {
          ...vcs,
          branchHolds: unread,
          holdsCommit: unread,
        })
        expect(archiveError(archived)).toContain("could not be read: read: disk is gone")
        expect(yield* Ref.get(released)).toBe(0)
      }),
    )
  })
})

describe("a step's commit in a checkout with no git repository", () => {
  it("fails the trak with the reason", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const released = yield* Ref.make(0)
        yield* create(id, "x")
        yield* act(id, 0, human.approve())
        const failed = yield* bare(released)(act(id, 1, human.approve()))
        expect(failed.state).toMatchObject({
          _tag: "Failed",
          error: "commit: the sandbox's checkout has no git repository",
        })
        expect(yield* Ref.get(released)).toBe(0)
      }),
    )
  })
})

/** What one remake did: the sandbox's releases and makings, in order, and what it logged. */
interface Renewed {
  readonly did: readonly string[]
  readonly logged: string
}

/** `renewSandbox` on such a sandbox, a person's Rebuild standing at `rebuild`. */
const renew = (id: TrakId, worktree: Worktree, rebuild: Rebuild | undefined) =>
  Effect.gen(function* () {
    const did: string[] = []
    const logged: string[] = []
    const logger = Logger.make(({ message }) => {
      logged.push(String(message))
    })
    const vcs = yield* Vcs
    const none = yield* Effect.provide(Sandboxes, NoSandboxesLayer)
    yield* Effect.orDie(renewSandbox(id, worktree.path)).pipe(
      Effect.provideService(Vcs, {
        ...vcs,
        dirty: () => Effect.fail(failing("read status")),
        carryOut: () => Effect.die("nothing can be carried out"),
        carryIn: () => Effect.die("nothing was carried out"),
        fetchWork: () => Effect.die("nothing can be fetched"),
        createWorktree: () =>
          Effect.sync(() => {
            did.push("made")
            return worktree
          }),
      }),
      Effect.provideService(Sandboxes, {
        ...none,
        release: () => Effect.sync(() => void did.push("released")),
        rebuildOf: () => Effect.succeed(rebuild),
      }),
      Effect.provide(Logger.replace(Logger.defaultLogger, logger)),
    )
    return { did, logged: logged.join("\n") } satisfies Renewed
  })

const KEPT = "is not made again and is kept as it is"

describe("making again a sandbox whose checkout has no git repository", () => {
  it("is made from the branch on a Rebuild, even where something ran, its files not carried", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const renewed = yield* renew(id, worktreeOf(yield* create(id, "x")), "rebuilding")
        expect(renewed.did).toEqual(["released", "made"])
        expect(renewed.logged).toContain("the files in the old checkout are not carried across")
      }),
    )
  })

  it("is kept on a Rebuild where the branch lacks the last commit", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const worktree = yield* failedAtMerge(id)
        const head = String(yield* lastCommit(id))
        yield* branchGone(worktree)
        const renewed = yield* renew(id, worktree, "rebuilding")
        expect(renewed.did).toEqual([])
        expect(renewed.logged).toContain(KEPT)
        expect(renewed.logged).toContain(`does not hold ${head}`)
      }),
    )
  })

  it.each([undefined, "waiting"] as const)(
    "is kept with nobody's Rebuild running (%s) where something ran",
    async (rebuild) => {
      expect.hasAssertions()
      await runFlowWithAgentLog(turns, (id) =>
        Effect.gen(function* () {
          const renewed = yield* renew(id, worktreeOf(yield* create(id, "x")), rebuild)
          expect(renewed.did).toEqual([])
          expect(renewed.logged).toContain(KEPT)
          expect(renewed.logged).toContain("ComposerReturned ran with nothing committed")
        }),
      )
    },
  )

  it("is kept with nobody asking where a failed seed killed a turn, and made again on a Rebuild", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const worktree = yield* committedNothing(id)
        const killed = Events.seedFailed("no space", undefined, { step: 1 })
        yield* seedLog(yield* Store, id, [killed])
        const kept = yield* renew(id, worktree, undefined)
        expect(kept.did).toEqual([])
        expect(kept.logged).toContain(KEPT)
        expect(kept.logged).toContain("SeedFailed at step 1 ran after the last commit")
        expect((yield* renew(id, worktree, "rebuilding")).did).toEqual(["released", "made"])
      }),
    )
  })

  it("is made from the branch with nobody asking where nothing ran", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(turns, (id) =>
      Effect.gen(function* () {
        const renewed = yield* renew(id, yield* failedAtMerge(id), undefined)
        expect(renewed.did).toEqual(["released", "made"])
        expect(renewed.logged).toContain("the files in the old checkout are not carried across")
      }),
    )
  })
})
