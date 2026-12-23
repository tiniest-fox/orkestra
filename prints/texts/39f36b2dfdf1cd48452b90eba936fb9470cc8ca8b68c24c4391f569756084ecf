// A sandbox whose checkout holds the trak's branch while its `HEAD` is unborn — a seed
// whose fetch landed and whose checkout did not. A remake of a stale sandbox makes it again
// from the branch rather than keeping it, and a drop's commit carries on past it to the
// removal, while any other commit fails with what the checkout is missing.
//
// The `Vcs` is the flow's fake, answering as the git adapter does on such a sandbox — that
// the adapter answers so is `vcs-git.test.ts`.

import { Effect, Logger, Ref } from "effect"
import { describe, expect, it } from "vitest"
import type { Runner } from "../../src/library/types/runner.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"
import { GitFailed } from "../../src/vcs/types/errors.js"
import type { Worktree } from "../../src/vcs/types/worktree.js"
import { Events } from "../../src/workflow/domain/event.js"
import type { TrakId } from "../../src/workflow/domain/trak.js"
import { advance, renewSandbox } from "../../src/workflow/runtime.js"
import { composer, runFlowWithAgentLog, step } from "../support/flow.js"
import { worktreeOf } from "../support/git.js"
import { act, create, human } from "../support/scenario.js"
import { runners } from "../support/library.js"
import { reply } from "../support/scripted-agent.js"

/** What the git adapter's commit fails with in a sandbox whose `HEAD` is unborn. */
const UNBORN = new GitFailed({
  op: "commit",
  reason: "the sandbox's checkout has no commit checked out",
  unborn: true,
})

const runner: Runner = {
  description: "Runs each trak in a sandbox of the fixture's.",
  secret: undefined,
  pass: [],
  idleMinutes: undefined,
  settings: {},
  path: "/nowhere/runner.sh",
}

const unused = Effect.die("not reached by these runs")

/** A runner's sandboxes that hold every trak on this machine, each release counted. */
const releasing = (released: Ref.Ref<number>): SandboxesShape => ({
  inUse: Effect.succeed(true),
  holds: () => Effect.succeed(true),
  placeOf: () => Effect.succeed(undefined),
  project: Effect.succeed(undefined),
  create: () => unused,
  status: () => unused,
  idOf: () => Effect.succeed("sbx-1"),
  list: unused,
  release: () => Ref.update(released, (n) => n + 1),
  kill: () => unused,
  expose: () => unused,
  reach: () => unused,
  healthThrough: () => unused,
  transfer: () => unused,
  retried: () => unused,
  place: () => unused,
  write: () => unused,
  collect: () => unused,
  moveOut: () => unused,
  readInside: () => unused,
  stats: () => unused,
  copyHomeBack: () => Effect.void,
  copyHomeIn: () => Effect.succeed(true),
  awake: () => Effect.succeed(0),
  lost: () => Effect.void,
  resuming: () => Effect.succeed(false),
  remakeWith: () => Effect.void,
  stopIdleUnder: () => Effect.void,
  waitingBy: () => Effect.void,
  rebuild: () => unused,
  rebuildOf: () => Effect.succeed(undefined),
  leftBehindTo: () => Effect.void,
  asWork: (work) => work,
  shell: () => unused,
})

/** The flow's own `Vcs`, its every commit failing as the unborn sandbox's does. */
const unbornCommits = <A, E, R>(work: Effect.Effect<A, E, R>) =>
  Effect.flatMap(Vcs, (vcs) =>
    Effect.provideService(work, Vcs, { ...vcs, commitWork: () => Effect.fail(UNBORN) }),
  )

/**
 * `renewSandbox` over the flow's `Vcs`, answering as an unborn sandbox does: dirty, and
 * nothing carried out. Counts each release and each remake, and returns what it logged.
 */
const renewUnborn = (
  id: TrakId,
  worktree: Worktree,
  released: Ref.Ref<number>,
  remade: Ref.Ref<number>,
) =>
  Effect.gen(function* () {
    const logged: string[] = []
    const logger = Logger.make(({ message }) => {
      logged.push(String(message))
    })
    const vcs = yield* Vcs
    yield* Effect.orDie(renewSandbox(id, worktree.path)).pipe(
      Effect.provideService(Vcs, {
        ...vcs,
        dirty: () => Effect.succeed(["?? README.md"]),
        carryOut: () => Effect.succeed("unborn"),
        carryIn: () => Effect.die("nothing was carried out"),
        fetchWork: () => Effect.void,
        createWorktree: () =>
          Effect.as(
            Ref.update(remade, (n) => n + 1),
            worktree,
          ),
      }),
      Effect.provideService(Sandboxes, releasing(released)),
      Effect.provide(runners({ runner })),
      Effect.provide(Logger.replace(Logger.defaultLogger, logger)),
    )
    return logged
  })

/** The lines of `logged` that say `text`. */
const mentioning = (logged: readonly string[], text: string): readonly string[] =>
  logged.filter((line) => line.includes(text))

describe("a stale sandbox whose HEAD is unborn", () => {
  it("is released and made again from the branch, its files not carried", async () => {
    await runFlowWithAgentLog([composer("work")], (id) =>
      Effect.gen(function* () {
        const worktree = worktreeOf(yield* create(id, "x"))
        const released = yield* Ref.make(0)
        const remade = yield* Ref.make(0)
        const logged = yield* renewUnborn(id, worktree, released, remade)
        expect(yield* Ref.get(released)).toBe(1)
        expect(yield* Ref.get(remade)).toBe(1)
        expect(mentioning(logged, "kept as it is")).toEqual([])
        expect(mentioning(logged, "has no commit checked out")).toHaveLength(1)
      }),
    )
  })
})

/** A step whose commit fails on the unborn sandbox, then the archive of the `Failed` trak. */
const failedThenArchived = (id: TrakId) =>
  unbornCommits(
    Effect.gen(function* () {
      yield* create(id, "x")
      yield* act(id, 0, human.approve())
      const failed = yield* act(id, 1, human.approve())
      expect(failed.state).toMatchObject({
        _tag: "Failed",
        error: "commit: the sandbox's checkout has no commit checked out",
      })
      const archived = yield* advance(id, Events.abandoned("archived"))
      expect(archived.state._tag).toBe("Abandoned")
    }),
  )

describe("a Failed trak whose sandbox's HEAD is unborn", () => {
  it("fails a step's commit with the reason, and its archive ends Abandoned", async () => {
    expect.hasAssertions()
    await runFlowWithAgentLog(
      [composer("work"), step(1, "work", reply.artifact("done"))],
      failedThenArchived,
    )
  })
})
