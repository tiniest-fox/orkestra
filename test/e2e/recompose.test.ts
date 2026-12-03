// Sending a failed turn back to the composer, through the route a press posts to.
//
// The theme is what a recompose owes beyond the domain's own test: the checkout it puts
// back, the session the composer runs on, what its prompt carries, and the failures the
// route turns away without writing anything, each seeded through the state it fails from.

import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { toWeb, type HttpServerResponse } from "@effect/platform/HttpServerResponse"
import { RefusalDto } from "@orkestra/shared/dto/common"
import { TrakDetailDto } from "@orkestra/shared/dto/trak"
import { composer, composerRuns, onGit, runFlowWithAgentLog, step } from "../support/flow.js"
import { create, idle, human, act } from "../support/scenario.js"
import { git, inWorktree, readInWorktree, worktreeOf, writeWork } from "../support/git.js"
import { crashesOn, failsToStartOn, onPrompt, reply } from "../support/scripted-agent.js"
import { serving } from "../support/http.js"
import { seedLog } from "../support/seed.js"
import { apiRouter } from "../../src/app/server.js"
import { Store } from "../../src/workflow/ports/store.js"
import { Events } from "../../src/workflow/domain/event.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { slotAt, TrakId } from "../../src/workflow/domain/trak.js"
import { advance } from "../../src/workflow/runtime.js"
import { SessionId } from "../../src/agent/types/session.js"
import { Actions } from "../../src/workflow/domain/human-action.js"
import { proposal } from "../../src/workflow/domain/outputs/proposal.js"
import { artifact as makeArtifact } from "../../src/workflow/domain/outputs/artifact.js"
import { finished } from "../../src/workflow/domain/outputs/finished.js"
import { BranchName, CommitSha, WorktreePath } from "../../src/vcs/index.js"

const { get, post } = serving(apiRouter())

const jsonOf = (response: HttpServerResponse): Effect.Effect<unknown> =>
  Effect.promise(async (): Promise<unknown> => JSON.parse(await toWeb(response).text()))

const trakOf = (id: TrakId) =>
  Effect.flatMap(Store, (store) => store.events(id)).pipe(
    Effect.map((events) => replayHistory(id, events)),
    Effect.orDie,
  )

const tagsOf = (id: TrakId) =>
  Effect.flatMap(Store, (store) => store.events(id)).pipe(
    Effect.map((events) => events.map((e) => e._tag)),
    Effect.orDie,
  )

const asksFor2 = (r: { readonly prompt: string }): boolean =>
  r.prompt.includes("artifact named `2-work`")

/** The list a reconsulted composer is told is run and kept, up to the blank line ending it. */
const keptIn = (prompt: string): string =>
  prompt.split("These steps have run and are kept")[1]?.split("\n\n")[1] ?? ""

/** What a step names when its model names no provider — failing before any session. */
const NO_PROVIDER = "no provider named by model nowhere/x"

/** The plan the recomposed composer answers with: one step, in place of the failed one. */
const recomposed = onPrompt(
  /sent the rest of the plan back/,
  reply.proposal("the work, re-cut", [{ agent: "plan", instruction: "Produce the other work." }]),
  "recomposed",
)

describe("recomposing a failed step", () => {
  it("drops the edits, composes fresh with the failure and the note, and stops at the plan gate", async () => {
    await onGit.runFlowWithAgentLog(
      [
        composer("plan", "work"),
        step(1, "plan", reply.artifact("the plan")),
        failsToStartOn(/Produce the work/, NO_PROVIDER),
        recomposed,
        failsToStartOn(/artifact named `4-plan`/, "connection closed"),
        step(4, "plan", reply.artifact("the other work")),
      ],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* create(id, "x", "auto")
          yield* idle(id)
          const failed = yield* trakOf(id)
          expect(failed.state).toMatchObject({ _tag: "Failed", kind: "provider" })
          const worktree = worktreeOf(failed)
          const tracked = git(worktree.path, "ls-files").split("\n")[0] ?? ""
          writeWork(worktree, "half-done.txt", "the failed turn's edit")
          writeWork(worktree, tracked, "overwritten by the failed turn")

          const response = yield* post(id, "recompose", { note: "use the plan agent" })
          expect(response.status).toBe(202)
          yield* idle(id)

          // The checkout is back at the last commit, and nothing of step 2 was kept.
          expect(inWorktree(worktree, "half-done.txt")).toBe(false)
          expect(readInWorktree(worktree, tracked)).not.toBe("overwritten by the failed turn")
          expect(git(worktree.path, "status", "--porcelain")).toBe("")
          // Nothing was committed and no effect ran between the failure and the new plan.
          const tags = yield* tagsOf(id)
          expect(tags.slice(tags.indexOf("TurnFailed"))).toEqual([
            "TurnFailed",
            "Recomposed",
            "ComposerReturned",
          ])

          // On a fresh session, told the kind, the error and the note.
          const runs = composerRuns(yield* agentLog)
          const asked = runs.at(-1)
          expect(asked?.resumeFrom).toBeUndefined()
          expect(asked?.sessionId).not.toBe(runs[0]?.sessionId)
          expect(asked?.prompt).toContain("command line or its provider failed")
          expect(asked?.prompt).toContain(NO_PROVIDER)
          expect(asked?.prompt).toContain("use the plan agent")
          // The failed entry is named as failed, never listed among the work that is kept.
          const kept = keptIn(asked?.prompt ?? "")
          expect(kept).toContain("`1-plan`")
          expect(kept).not.toContain("`2-work`")

          // Stopped for a person even on auto, with the failed entry marked.
          const answered = yield* trakOf(id)
          expect(answered.state._tag).toBe("AwaitingProposal")
          expect(slotAt(answered, 2).failed).toBe(true)

          // Neither the next run nor a later restart asks the failed entry again.
          const failedAgain = yield* act(id, 0, human.approve())
          expect(failedAgain.failedFrom).toMatchObject({ _tag: "AgentWorking", step: 4 })
          yield* advance(id, Events.restarted(undefined))
          yield* idle(id)
          const log = yield* agentLog
          expect(log.requests.filter(asksFor2)).toHaveLength(1)
          expect(log.matched).toContain("step:4-plan")
        }),
    )
  })
})

describe("recomposing a failed composer", () => {
  it("runs it again on a session that is not the one it failed on", async () => {
    await runFlowWithAgentLog(
      [
        crashesOn(/Compose a pipeline/, "exit 1: connection closed mid-response"),
        onPrompt(
          /Your own last turn failed/,
          reply.proposal("the work", [{ agent: "plan", instruction: "Produce the plan." }]),
          "recomposed",
        ),
      ],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* create(id, "x")
          yield* idle(id)
          const failed = yield* trakOf(id)
          expect(failed.state).toMatchObject({ _tag: "Failed", kind: "provider" })
          const detail = Schema.decodeUnknownSync(TrakDetailDto)(
            yield* jsonOf(yield* get(`/${id}`)),
          )
          expect(detail.state).toMatchObject({ _tag: "Failed", recompose: "composer" })

          expect((yield* post(id, "recompose", {})).status).toBe(202)
          yield* idle(id)

          const runs = composerRuns(yield* agentLog)
          expect(runs).toHaveLength(2)
          expect(runs[1]?.resumeFrom).toBeUndefined()
          expect(runs[1]?.sessionId).not.toBe(runs[0]?.sessionId)
          expect((yield* trakOf(id)).state._tag).toBe("AwaitingProposal")
        }),
    )
  })
})

const ready = Events.worktreeReady({
  path: WorktreePath.make("/tmp/wt"),
  branch: BranchName.make("trak/t"),
  base: CommitSha.make("base000"),
})
const sid = SessionId.make("00000000-0000-4000-8000-0000000000aa")
/** A trak whose composer found the work already done, resting `Finished`. */
const finishedLog = [
  Events.trakCreated("d"),
  ready,
  Events.composerReturned(sid, finished("already done")),
  Events.workCommitted(undefined),
]
/** One step run, approved and committed — standing in `Effecting`. */
const effectingLog = [
  Events.trakCreated("d"),
  ready,
  Events.composerReturned(sid, proposal("d", [{ agent: "a", instruction: "x" }])),
  Events.humanActed(0, Actions.approve()),
  Events.conditionsMet(1, []),
  Events.agentReturned(1, sid, makeArtifact({ Summary: "s" })),
  Events.checksPassed(1, []),
  Events.humanActed(1, Actions.approve()),
  Events.workCommitted(undefined, 1),
]

/**
 * Every failure that is not a turn's, each reached the way the engine reaches it — a
 * merge from `Merging`, an archive from `Closing`, a project script from `Effecting` —
 * with the kind it settles. A seed that skipped the state it fails from would settle
 * `Failed{engine}` instead and prove nothing about the kind it is named for.
 */
const seeds = [
  { kind: "worktree", log: [Events.trakCreated("d"), Events.worktreeFailed("no space left")] },
  {
    kind: "worktree",
    setup: "no lockfile",
    log: [
      Events.trakCreated("d"),
      ready,
      Events.setupStarted(),
      Events.setupFailed("setup failed in /w:\nno lockfile", { output: "no lockfile" }),
    ],
  },
  {
    kind: "merge",
    log: [...finishedLog, Events.merged(), Events.mergeFailed("merge: git merge exited 2")],
  },
  {
    kind: "archive",
    log: [...finishedLog, Events.closed(), Events.worktreeFailed("remove worktree: busy")],
  },
  {
    kind: "project",
    log: [...effectingLog, Events.effectFailed(1, "open-pr", "gh: not logged in")],
  },
] as const

describe("what the route turns away", () => {
  it("refuses every failure that is not a turn's with 409, offers none, and appends nothing", async () => {
    await runFlowWithAgentLog([composer("plan")], () =>
      Effect.gen(function* () {
        const store = yield* Store
        for (const [n, seed] of seeds.entries()) {
          const at = TrakId.make(`seeded-${String(n)}-${seed.kind}`)
          yield* seedLog(store, at, seed.log).pipe(Effect.orDie)
          const { state } = yield* trakOf(at)
          expect({ at, state }).toMatchObject({
            at,
            state: {
              _tag: "Failed",
              kind: seed.kind,
              ...("setup" in seed ? { setup: seed.setup } : {}),
            },
          })
          const detail = Schema.decodeUnknownSync(TrakDetailDto)(
            yield* jsonOf(yield* get(`/${at}`)),
          )
          expect(detail.state).not.toHaveProperty("recompose")

          const response = yield* post(at, "recompose", { note: "n" })
          expect({ at, status: response.status }).toStrictEqual({ at, status: 409 })
          expect(Schema.decodeUnknownSync(RefusalDto)(yield* jsonOf(response))).toStrictEqual({
            _tag: "NotRecomposable",
          })
          expect((yield* store.events(at).pipe(Effect.orDie)).length).toBe(seed.log.length)
        }
        expect((yield* post("nobody", "recompose", {})).status).toBe(404)
      }),
    )
  })
})
