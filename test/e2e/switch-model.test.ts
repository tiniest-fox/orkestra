// Moving a failed step whose CLI could not run onto another model, through the route a
// press posts to.
//
// The theme is what a switch owes beyond the domain's own test: the checkout it puts
// back, the model and the session the step runs on next, and the presses the route turns
// away without writing anything.

import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { toWeb, type HttpServerResponse } from "@effect/platform/HttpServerResponse"
import { RefusalDto } from "@orkestra/shared/dto/common"
import { TrakDetailDto } from "@orkestra/shared/dto/trak"
import type { SessionRequest } from "../../src/agent/types/session.js"
import type { Library } from "../../src/library/types/library.js"
import type { Event } from "../../src/workflow/domain/event.js"
import { apiRouter } from "../../src/app/server.js"
import { Store } from "../../src/workflow/ports/store.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import type { TrakId } from "../../src/workflow/domain/trak.js"
import { composer, onGit, runFlow, step, stepRuns } from "../support/flow.js"
import { git, inWorktree, readInWorktree, worktreeOf, writeWork } from "../support/git.js"
import { serving } from "../support/http.js"
import { library } from "../support/library.js"
import { create, idle } from "../support/scenario.js"
import { cannotRunOn, failsToStartOn, reply } from "../support/scripted-agent.js"

const { get, post } = serving(apiRouter())

const jsonOf = (response: HttpServerResponse): Effect.Effect<unknown> =>
  Effect.promise(async (): Promise<unknown> => JSON.parse(await toWeb(response).text()))

const eventsOf = (id: TrakId) =>
  Effect.flatMap(Store, (store) => store.events(id)).pipe(Effect.orDie)

const trakOf = (id: TrakId) => Effect.map(eventsOf(id), (events) => replayHistory(id, events))

/** A model on a second CLI: the scripted registry answers to its own name as a qualifier. */
const OTHER = "scripted/other"

/** The fixture fleet, with `models.yaml` listing a model on another CLI than `work`'s. */
const withOther = (): Library => {
  const lib = library()
  return { ...lib, models: { ...lib.models, allowed: [...lib.models.allowed, OTHER] } }
}

const SIGNED_OUT = "Not logged in · Please run /login"

/** Plan, then work — whose CLI is signed out on its first turn. */
const signedOut = [
  composer("plan", "work"),
  step(1, "plan", reply.artifact("the plan")),
  cannotRunOn(/artifact named `2-work`/, "signed_out", SIGNED_OUT),
]

/** The failed turn's ending and the two events after it. */
const afterFailure = (events: readonly Event[]): readonly string[] => {
  const tags = events.map((e) => e._tag)
  const at = tags.indexOf("TurnFailed")
  return tags.slice(at, at + 3)
}

const isSwitch = (e: Event): boolean => e._tag === "ModelSwitched"

const asksForWork = (r: SessionRequest): boolean => r.prompt.includes("artifact named `2-work`")

const refusalOf = (response: HttpServerResponse) =>
  Effect.map(jsonOf(response), (body) => Schema.decodeUnknownSync(RefusalDto)(body)._tag)

describe("switching the model of a step whose CLI could not run", () => {
  it("drops the edits and runs the step again on the pick, in a new conversation", async () => {
    await onGit.runFlowWithAgentLog(
      [...signedOut, step(2, "work", reply.artifact("the work"))],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* create(id, "x", "auto")
          yield* idle(id)
          const failed = yield* trakOf(id)
          expect(failed.state).toMatchObject({
            _tag: "Failed",
            kind: "provider",
            cannotRun: "signed_out",
          })
          const detail = Schema.decodeUnknownSync(TrakDetailDto)(
            yield* jsonOf(yield* get(`/${id}`)),
          )
          expect(detail.state).toMatchObject({ _tag: "Failed", cannotRun: "signed_out" })

          const worktree = worktreeOf(failed)
          const tracked = git(worktree.path, "ls-files").split("\n")[0] ?? ""
          writeWork(worktree, "half-done.txt", "the failed turn's edit")
          writeWork(worktree, tracked, "overwritten by the failed turn")

          const response = yield* post(id, "switch-model", { model: OTHER })
          expect(response.status).toBe(202)
          yield* idle(id)

          // The checkout is back at the last commit.
          expect(inWorktree(worktree, "half-done.txt")).toBe(false)
          expect(readInWorktree(worktree, tracked)).not.toBe("overwritten by the failed turn")
          const events = yield* eventsOf(id)
          expect(afterFailure(events)).toEqual(["TurnFailed", "ModelSwitched", "AgentReturned"])
          expect(events.find(isSwitch)).toMatchObject({ step: 2, model: OTHER, from: "sonnet" })

          // On the pick, from the step's full brief, in a conversation nobody resumed.
          const runs = stepRuns(yield* agentLog).filter(asksForWork)
          expect([runs[0]?.model, runs[1]?.model]).toEqual(["sonnet", "other"])
          expect(runs).toHaveLength(2)
          expect(runs[1]?.resumeFrom).toBeUndefined()
          expect(runs[1]?.sessionId).not.toBe(runs[0]?.sessionId)
          expect(runs[1]?.prompt).toBe(runs[0]?.prompt)
          expect((yield* trakOf(id)).state._tag).not.toBe("Failed")
        }),
      withOther(),
    )
  })
})

describe("what the route turns away", () => {
  it("refuses a model models.yaml does not list, and one on the CLI that could not run", async () => {
    await runFlow(
      signedOut,
      (id) =>
        Effect.gen(function* () {
          yield* create(id, "x", "auto")
          yield* idle(id)
          const before = (yield* eventsOf(id)).length

          const unlisted = yield* post(id, "switch-model", { model: "gpt-9" })
          expect(unlisted.status).toBe(409)
          expect(yield* refusalOf(unlisted)).toBe("ModelRefused")

          // `work` runs on `sonnet`, and `haiku` is on the same CLI.
          const sameCli = yield* post(id, "switch-model", { model: "haiku" })
          expect(sameCli.status).toBe(409)
          expect(yield* refusalOf(sameCli)).toBe("ModelRefused")

          expect((yield* eventsOf(id)).length).toBe(before)
          expect((yield* trakOf(id)).state).toMatchObject({ cannotRun: "signed_out" })
        }),
      withOther(),
    )
  })

  it("refuses a failure that is not one the CLI could not run, and offers it nowhere", async () => {
    await runFlow(
      [
        composer("plan", "work"),
        step(1, "plan", reply.artifact("the plan")),
        failsToStartOn(/artifact named `2-work`/, "usage limit reached"),
      ],
      (id) =>
        Effect.gen(function* () {
          yield* create(id, "x", "auto")
          yield* idle(id)
          expect((yield* trakOf(id)).state).toMatchObject({ _tag: "Failed", kind: "provider" })
          const detail = Schema.decodeUnknownSync(TrakDetailDto)(
            yield* jsonOf(yield* get(`/${id}`)),
          )
          expect(detail.state).not.toHaveProperty("cannotRun")
          const before = (yield* eventsOf(id)).length

          const response = yield* post(id, "switch-model", { model: OTHER })
          expect(response.status).toBe(409)
          expect(yield* refusalOf(response)).toBe("NotSwitchable")
          expect((yield* eventsOf(id)).length).toBe(before)
        }),
      withOther(),
    )
  })
})
