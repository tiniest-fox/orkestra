/**
 * A trak whose composer ran three compose entries on one session: the first plan, a
 * reconsult a step's raised work bought — whose first turn failed and was retried — and
 * the rework of a mid-step plan that waited on the step after it. Every composer turn on
 * a trak resumes one session, so only the `entry` each return names, and the instant each
 * turn's lines were stamped, can tell the three runs apart.
 */

import type { ComposerOutputDto, EventDto, PlanDto, TranscriptEntryDto } from "../../../api/types"
import {
  makeAgentReturned,
  makeAgentStep,
  makeComposeEntry,
  makeComposerReturned,
  makePlan,
  makeSession,
  makeSpawned,
  makeTool,
  makeTurnFailed,
} from "../../../fixtures"

const SESSION = "s-composer"

const proposal = (title: string, agent: string): ComposerOutputDto => ({
  type: "proposal",
  title,
  steps: [makeAgentStep({ agent, instruction: `do ${agent}` })],
})

export const oneSessionPlan: PlanDto = makePlan({
  title: "Export a transcript",
  steps: [
    makeComposeEntry(),
    makeAgentStep({ agent: "build", instruction: "do build" }),
    makeComposeEntry({
      why: { _tag: "Raised", step: 1, requirements: ["a cache"], corrections: [] },
    }),
    makeAgentStep({ agent: "cache", instruction: "do cache" }),
    makeComposeEntry({ why: { _tag: "Reworked", step: 3, plan: "p-1" } }),
    makeAgentStep({ agent: "docs", instruction: "do docs" }),
  ],
})

export const oneSessionLog: readonly EventDto[] = [
  makeComposerReturned({
    sessionId: SESSION,
    entry: 0,
    at: 100,
    output: proposal("Export a transcript", "build"),
  }),
  makeAgentReturned({ step: 1, sessionId: "s-build", at: 200 }),
  makeTurnFailed({ sessionId: SESSION, reason: "the CLI exited 1", at: 300 }),
  makeComposerReturned({
    sessionId: SESSION,
    entry: 2,
    at: 400,
    output: proposal("Add the cache", "cache"),
  }),
  makeAgentReturned({ step: 3, sessionId: "s-cache", at: 500 }),
  makeComposerReturned({
    sessionId: SESSION,
    entry: 4,
    at: 600,
    output: proposal("Write the docs", "docs"),
  }),
]

/** One composer turn on the shared session, its lines stamped at `at` and the tool named `tool`. */
const composerTurn = (pid: number, at: number, tool: string): TranscriptEntryDto[] => [
  makeSpawned({ pid, position: "composer", at }),
  makeSession({ id: SESSION, position: "composer", at }),
  makeTool({ name: tool, position: "composer", at: at + 1 }),
]

const stepTurn = (pid: number, step: number, at: number): TranscriptEntryDto[] => [
  makeSpawned({ pid, position: step, at }),
  makeSession({ id: `s-${String(step)}`, position: step, at }),
]

export const oneSessionTranscript: readonly TranscriptEntryDto[] = [
  ...composerTurn(1, 90, "first"),
  ...stepTurn(2, 1, 150),
  ...composerTurn(3, 290, "reconsult-failed"),
  ...composerTurn(4, 390, "reconsult"),
  ...stepTurn(5, 3, 450),
  ...composerTurn(6, 590, "rework"),
]

/** The tool names a row's turns used, which is which composer turns it was handed. */
export const toolsOf = (turns: readonly { readonly entries: readonly TranscriptEntryDto[] }[]) =>
  turns.flatMap((t) => t.entries.flatMap((e) => (e._tag === "Tool" ? [e.name] : [])))
