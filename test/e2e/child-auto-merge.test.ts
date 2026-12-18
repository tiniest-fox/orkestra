// A spawned child with auto-merge on, end to end: it merges into its parent's checkout
// with nobody pressing Merge, resolves a conflict with its parent with no gate stopping
// it, and stops for its person once the sends are spent.
//
// Real git throughout, for `merge-conflict.test.ts`'s reason: what has to be true is that
// the parent's checkout holds the child's work, and only the repository can say so.

import * as fs from "node:fs"
import * as path from "node:path"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { afterConflict, child, childStep, composer, onGit, spawn, step } from "../support/flow.js"
import { commitInWorktree, resolveInward, worktreeOf, writeWork } from "../support/git.js"
import { act, countTag, expectState, human, logTags } from "../support/scenario.js"
import { library } from "../support/library.js"
import { onPromptAfter, reply } from "../support/scripted-agent.js"
import type { Worktree } from "../../src/vcs/index.js"
import { Events } from "../../src/workflow/domain/event.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { slotAt, type Trak, type TrakId } from "../../src/workflow/domain/trak.js"
import { Store } from "../../src/workflow/ports/store.js"
import { advance, driveChild, landOnParent } from "../../src/workflow/runtime.js"

const { runFlow } = onGit

/** The fleet, plus the role a resolution is planned for — `merge-conflict.test.ts`'s. */
const withResolve = (): ReturnType<typeof library> => {
  const lib = library()
  return {
    ...lib,
    agents: new Map(lib.agents).set("resolve", {
      name: "resolve",
      description: "Settles what two branches disagree about.",
      brief: "Merge the destination inward and settle it.",
      model: "opus",
      permission: "write",
      sections: [
        { title: "Summary", description: "What disagreed.", when: undefined, figure: undefined },
      ],
      checks: [],
      effects: [],
      conditions: [],
      processes: [],
      skills: [],
      start: false,
      place: "sandbox" as const,
      icon: undefined,
      effort: undefined,
    }),
  }
}

/** The trak as it stands now, without acting on it. */
const current = (id: TrakId) =>
  Effect.gen(function* () {
    const store = yield* Store
    return replayHistory(id, yield* store.events(id))
  })

/**
 * A `manual` parent, born with auto-merge on or off, parked at its spawn. `manual` is the
 * point: no mode would end its children for it, so whatever merges did so on auto-merge.
 */
const parkedAtSpawn = (id: TrakId, autoMerge: boolean) =>
  Effect.gen(function* () {
    const born = yield* advance(
      id,
      Events.trakCreated("Rate-limit the public API", undefined, "manual", autoMerge),
    )
    yield* act(id, 0, human.approve())
    const parked = yield* act(id, 1, human.approve())
    expect(parked.state).toEqual({ _tag: "AwaitingChildren", step: 2 })
    return { parent: worktreeOf(born), parked }
  })

/** The child's one step approved, with `file` written in its checkout first. */
const finishPiece = (kid: Trak, file: string, content: string) =>
  Effect.gen(function* () {
    writeWork(worktreeOf(kid), file, content)
    return yield* act(kid.id, 0, human.approve())
  })

/** The parent's branch moves under the child, on the file the child wrote. */
const parentGetsThereFirst = (parent: Worktree, file: string) => {
  writeWork(parent, file, "the parent's answer\n")
  commitInWorktree(parent, "the parent got there first")
}

/** What the resolve does before the test hands it its git. */
const nothing = (): void => undefined

const onePiece = spawn(child("work", "the handler"))

describe("a child born of a parent with auto-merge on", () => {
  it("merges into its parent's checkout and lands with no press, on manual", async () => {
    await runFlow(
      [
        composer("work", onePiece, "plan"),
        step(1, "work", reply.artifact("the change")),
        childStep("work", "the handler", reply.artifact("the piece")),
      ],
      (id) =>
        Effect.gen(function* () {
          const { parent, parked } = yield* parkedAtSpawn(id, true)
          const kid = yield* driveChild(parked, 2, 0)
          expect(kid.autoMerge).toEqual({ sentBack: 0, stopped: undefined })

          const ended = yield* finishPiece(kid, "handler.ts", "the child's answer\n")
          expectState(ended, "Merged")
          // The step's gate is the person's, as `manual` says; the ending is not.
          expect(yield* countTag(kid.id, "Merged")).toBe(0)
          expect(fs.readFileSync(path.join(parent.path, "handler.ts"), "utf8")).toBe(
            "the child's answer\n",
          )

          yield* landOnParent(ended)
          const landed = slotAt(yield* current(id), 2).children[0]?.landing
          expect(landed?.sha).toBeDefined()
        }),
    )
  })

  it("holds at Finished as today where the parent's auto-merge is off", async () => {
    await runFlow(
      [
        composer("work", onePiece, "plan"),
        step(1, "work", reply.artifact("the change")),
        childStep("work", "the handler", reply.artifact("the piece")),
      ],
      (id) =>
        Effect.gen(function* () {
          const { parked } = yield* parkedAtSpawn(id, false)
          const kid = yield* driveChild(parked, 2, 0)
          expect(kid.autoMerge).toBeUndefined()
          expectState(yield* finishPiece(kid, "handler.ts", "the child's answer\n"), "Finished")
          expect(yield* countTag(kid.id, "WorkMerged")).toBe(0)
        }),
    )
  })
})

describe("a child with auto-merge on that conflicts with its parent", () => {
  it("resolves it with no gate stopping it, merges again, and lands with a sha", async () => {
    // The resolve's own git, done while its turn runs — which is the only moment there is
    // with no gate on either side of it.
    let resolve = nothing
    await runFlow(
      [
        composer("work", onePiece, "plan"),
        step(1, "work", reply.artifact("the change")),
        childStep("work", "the handler", reply.artifact("the piece")),
        afterConflict("resolve"),
        onPromptAfter(
          /artifact named `2-resolve`/,
          Effect.sync(() => resolve()),
          reply.artifact("took both sides"),
        ),
      ],
      (id) =>
        Effect.gen(function* () {
          const { parent, parked } = yield* parkedAtSpawn(id, true)
          const kid = yield* driveChild(parked, 2, 0)
          const piece = worktreeOf(kid)
          resolve = () => resolveInward(piece, parent.branch, { "handler.ts": "both answers\n" })
          parentGetsThereFirst(parent, "handler.ts")

          const ended = yield* finishPiece(kid, "handler.ts", "the child's answer\n")

          expectState(ended, "Merged")
          expect(yield* logTags(kid.id)).toEqual([
            "TrakCreated",
            "WorktreeReady",
            "ConditionsMet",
            "AgentReturned",
            "ChecksPassed",
            "HumanActed", // the step's own gate, which `manual` keeps
            "WorkCommitted",
            "EffectsRan",
            "WorkCommitted", // Integrating's catch-all, and the child ends itself
            "Conflicted", // one send spent, and every gate after it taken
            "ComposerReturned",
            "ConditionsMet",
            "AgentReturned",
            "ChecksPassed",
            "WorkCommitted",
            "EffectsRan",
            "WorkCommitted",
            "WorkMerged",
            "WorktreeRemoved",
          ])
          expect(ended.autoMerge).toEqual({ sentBack: 1, stopped: undefined })
          expect(fs.readFileSync(path.join(parent.path, "handler.ts"), "utf8")).toBe(
            "both answers\n",
          )

          yield* landOnParent(ended)
          expect(slotAt(yield* current(id), 2).children[0]?.landing?.sha).toBeDefined()
        }),
      withResolve(),
    )
  })

  it("stops after the sends are spent, holds at Finished, and a person's Merge then merges it", async () => {
    // Each round re-cuts the plan with a resolve that never clears the conflict.
    const rounds = [2, 4, 6].flatMap((at) => [
      afterConflict("resolve"),
      step(at, "resolve", reply.artifact("could not settle it")),
    ])
    await runFlow(
      [
        composer("work", onePiece, "plan"),
        step(1, "work", reply.artifact("the change")),
        childStep("work", "the handler", reply.artifact("the piece")),
        ...rounds,
      ],
      (id) =>
        Effect.gen(function* () {
          const { parent, parked } = yield* parkedAtSpawn(id, true)
          const kid = yield* driveChild(parked, 2, 0)
          parentGetsThereFirst(parent, "handler.ts")

          const stopped = yield* finishPiece(kid, "handler.ts", "the child's answer\n")

          // Three sends, then the fourth conflict stops rather than composing again.
          expectState(stopped, "Finished")
          expect(yield* countTag(kid.id, "Conflicted")).toBe(3)
          expect((yield* logTags(kid.id)).at(-1)).toBe("AutoMergeStopped")
          expect(stopped.autoMerge).toEqual({
            sentBack: 3,
            stopped: { _tag: "Conflict", into: parent.branch },
          })
          expect(stopped.resolving).toBe(false)

          // The person settles it by hand and presses Merge, which goes in.
          resolveInward(worktreeOf(stopped), parent.branch, { "handler.ts": "both answers\n" })
          expectState(yield* advance(kid.id, Events.merged()), "Merged")
          expect(fs.readFileSync(path.join(parent.path, "handler.ts"), "utf8")).toBe(
            "both answers\n",
          )
        }),
      withResolve(),
    )
  })
})

describe("two siblings that end together", () => {
  it("merge into the parent's checkout one after the other", async () => {
    await runFlow(
      [
        composer("work", spawn(child("work", "the handler"), child("work", "the client")), "plan"),
        step(1, "work", reply.artifact("the change")),
        childStep("work", "the handler", reply.artifact("the piece")),
        childStep("work", "the client", reply.artifact("the other piece")),
      ],
      (id) =>
        Effect.gen(function* () {
          const { parent, parked } = yield* parkedAtSpawn(id, true)
          const handler = yield* driveChild(parked, 2, 0)
          const client = yield* driveChild(parked, 2, 1)

          // Both approved at once, so both endings run `git merge` in one worktree together.
          const [a, b] = yield* Effect.all(
            [
              finishPiece(handler, "handler.ts", "the handler\n"),
              finishPiece(client, "client.ts", "the client\n"),
            ],
            { concurrency: "unbounded" },
          )

          expect([a.state._tag, b.state._tag]).toEqual(["Merged", "Merged"])
          expect(fs.readFileSync(path.join(parent.path, "handler.ts"), "utf8")).toBe(
            "the handler\n",
          )
          expect(fs.readFileSync(path.join(parent.path, "client.ts"), "utf8")).toBe("the client\n")
        }),
    )
  })
})
