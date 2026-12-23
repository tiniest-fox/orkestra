// The composer sides of a trak's tools. A conversation turn of its composer is handed the
// composer side in place of a step's tools: `propose_plan`, `propose_hand_off` and the
// composer's read tools, and nothing a step's turn owns. A compose turn is handed the reads
// side: the read tools alone, since its decisions are the envelope it ends on. Served by the
// routes `trak-tools.ts` and `trak-mcp.ts` already answer, asked for with `as=composer` and
// `as=reads`.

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
import { carryOutFate, COMPOSER_SIDE, midStepProposal, noteComposer, workdir } from "./drive.js"
import type { READS_SIDE } from "./drive.js"
import { composerReadToolNames, isComposerReadTool, READ_TOOLS, readCall } from "./read-tools.js"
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

/** Which composer side a session is: its conversation's, or its compose turn's. */
export type ComposerSide = typeof COMPOSER_SIDE | typeof READS_SIDE

/**
 * A composer side's list: on the composer side the same two tools at every turn, each
 * refused where it cannot land, then the read tools; on the reads side the read tools alone.
 */
export const composerToolList = (side: ComposerSide) =>
  Effect.gen(function* () {
    const prompts = yield* Prompts
    const moves = side === COMPOSER_SIDE ? Object.keys(COMPOSER_TOOLS).filter(isComposerTool) : []
    const list: McpToolListDto = {
      tools: [
        ...moves.map((name) => ({
          name,
          description: render(prompts, descriptionOf(name), {}),
          inputSchema: inputSchemaOf(COMPOSER_TOOLS[name]),
        })),
        ...composerReadToolNames().map((name) => ({
          name,
          description: render(prompts, `trak/tool-${name}`, {}),
          inputSchema: inputSchemaOf(READ_TOOLS[name]),
        })),
      ],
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
 * One call on a composer side, answered as `trak/tool-result` words it, or `undefined` for a
 * name that side does not offer.
 *
 * **A read is answered as a step's is**: read as the trak, by the rule `People.readable`
 * applies to its turns, so the composer reads what the trak's owner may read and nothing
 * more. Like a goal composer's read it needs no turn running: it moves nothing.
 *
 * A move is refused where no conversation turn of this trak's composer is running: a call
 * outside one has nothing to belong to.
 */
export const composerToolCall = (
  id: TrakId,
  side: ComposerSide,
  name: string,
  request: McpToolCallDto,
) =>
  Effect.gen(function* () {
    if (isComposerReadTool(name)) {
      const { hide, answer } = yield* hidingAnswers
      const events = yield* (yield* Store).events(id)
      if (events.length === 0) return answer(refused({ noTrak: id }))
      const trak = replayHistory(id, events)
      return answer(yield* readCall({ kind: "trak", trak }, name, request.arguments, hide))
    }
    if (side !== COMPOSER_SIDE || !isComposerTool(name)) return undefined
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
