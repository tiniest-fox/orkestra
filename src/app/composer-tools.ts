// The composer side of a trak's tools: what a conversation turn of its composer is handed
// in place of a step's tools — `propose_plan` and `propose_hand_off`, and nothing a step's
// turn owns. Served by the routes `trak-tools.ts` and `trak-mcp.ts` already answer, asked for
// with `as=composer`.

import { randomUUID } from "node:crypto"
import { Effect, Schema } from "effect"
import type { McpToolCallDto, McpToolListDto } from "@orkestra/shared/dto/goals"
import { render, type TemplateName } from "../prompts/index.js"
import { Prompts } from "../prompts/ports/prompts.js"
import { RunningFate } from "../workflow/domain/outputs/mid-step.js"
import { Proposal } from "../workflow/domain/outputs/proposal.js"
import { Events } from "../workflow/domain/event.js"
import { replayHistory } from "../workflow/domain/replay.js"
import type { Trak, TrakId } from "../workflow/domain/trak.js"
import { Store } from "../workflow/ports/store.js"
import { ComposerDrives } from "./composer-drives.js"
import { carryOutFate, midStepProposal, noteComposer, workdir } from "./drive.js"
import { type Answer, did, hidingAnswers, inputSchemaOf, refused, withArgs } from "./tool-answer.js"

/** Each composer tool's arguments; its description is the template `trak/tool-<name>`. */
const COMPOSER_TOOLS = {
  propose_plan: Schema.Struct({
    title: Proposal.fields.title,
    rationale: Proposal.fields.rationale,
    steps: Proposal.fields.steps,
    ambiguity: Proposal.fields.ambiguity,
    running: RunningFate,
  }),
  propose_hand_off: Schema.Struct({ description: Schema.NonEmptyTrimmedString }),
} as const

type ComposerTool = keyof typeof COMPOSER_TOOLS

const isComposerTool = (name: string): name is ComposerTool => Object.hasOwn(COMPOSER_TOOLS, name)

const descriptionOf = (name: ComposerTool): TemplateName => `trak/tool-${name}`

/** The composer side's list: the same two tools at every turn, each refused where it cannot land. */
export const composerToolList = Effect.gen(function* () {
  const prompts = yield* Prompts
  const tools = Object.keys(COMPOSER_TOOLS).filter(isComposerTool)
  const list: McpToolListDto = {
    tools: tools.map((name) => ({
      name,
      description: render(prompts, descriptionOf(name), {}),
      inputSchema: inputSchemaOf(COMPOSER_TOOLS[name]),
    })),
  }
  return list
})

/**
 * A plan beside the running step: decoded as an end-of-turn plan is, appended, and answered
 * with where it landed — waiting at the plan gate, or applied at once by the run mode, whose
 * fate for the running step is then carried out here. Refused where no step is running, and
 * where the composer is already owed a turn for another reason: a reconsult or a replan, whose
 * own turn answers it.
 */
const proposePlan = (
  trak: Trak,
  args: Schema.Schema.Type<(typeof COMPOSER_TOOLS)["propose_plan"]>,
  call: string | undefined,
) =>
  Effect.gen(function* () {
    const state = trak.state
    if (state._tag !== "AgentWorking") return refused({ noStepRunning: true })
    if (trak.reconsult !== undefined) return refused({ composerOwed: true })
    const session = yield* (yield* ComposerDrives).session(trak.id)
    if (session === undefined) return refused({ noConversation: true })
    const { running, ...plan } = args
    const decoded = yield* midStepProposal(trak, plan)
    if (decoded._tag === "Left") return refused({ planRefused: decoded.left })
    const id = call ?? `plan-${randomUUID()}`
    const after = yield* noteComposer(
      trak.id,
      Events.midStepProposed(id, state.step, decoded.right, running, session),
    )
    const landed = after.midStep.find((p) => p.id === id)
    if (landed?.outcome._tag === "Applied") {
      yield* carryOutFate(trak.id, landed, workdir(after))
      return did({ planApplied: decoded.right.title })
    }
    if (landed?.outcome._tag === "Waiting") {
      const entry = after.plan?.steps[state.step]
      const agent = entry !== undefined && "agent" in entry ? entry.agent : `step ${state.step}`
      return did({ planWaiting: agent })
    }
    // The step ended between the read and the append, and the plan was withdrawn as it landed.
    return refused({ noStepRunning: true })
  })

/** A hand-off proposed: appended, and opened only by a person. Refused on a child and a goal's trak. */
const proposeHandOff = (trak: Trak, description: string, call: string | undefined) =>
  trak.parent !== undefined || trak.goal !== undefined
    ? Effect.succeed(refused({ cannotHandOff: true }))
    : Effect.as(
        noteComposer(
          trak.id,
          Events.handOffProposed(call ?? `handoff-${randomUUID()}`, description),
        ),
        did({ handOffProposed: true }),
      )

/**
 * One call on the composer side, answered as `trak/tool-result` words it, or `undefined` for
 * a name that is no composer tool. Refused where no conversation turn of this trak's composer
 * is running: a call outside one has nothing to belong to.
 */
export const composerToolCall = (id: TrakId, name: string, request: McpToolCallDto) =>
  Effect.gen(function* () {
    if (!isComposerTool(name)) return undefined
    const { answer } = yield* hidingAnswers
    if (!(yield* (yield* ComposerDrives).running(id))) {
      return answer(refused({ noConversation: true }))
    }
    const trak = replayHistory(id, yield* (yield* Store).events(id))
    const made: Answer =
      name === "propose_plan"
        ? yield* withArgs(COMPOSER_TOOLS.propose_plan, request.arguments, (a) =>
            proposePlan(trak, a, request.call),
          )
        : yield* withArgs(COMPOSER_TOOLS.propose_hand_off, request.arguments, (a) =>
            proposeHandOff(trak, a.description, request.call),
          )
    return answer(made)
  })
