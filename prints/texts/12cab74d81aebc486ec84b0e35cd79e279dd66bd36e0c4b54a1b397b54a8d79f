/**
 * What people said to the steps since the composer last answered, and what the steps
 * said back — the dialogue every composer prompt carries, because an agreement a person
 * reaches with a step is an agreement the composer plans from.
 *
 * **Words only.** A person's chat at a step's gate, a message a running step read, the
 * answers given to a step's questions beside the questions themselves, and a step's prose
 * reply. Tool calls, thinking and documents never reach here: the log holds none of the
 * first two, and the third reaches the composer by path.
 *
 * **Read off the log by replaying it**, because which step a press or a message reached is
 * the state the trak stood in when it landed — a gate's step, or the step running — and
 * nothing on the event says so. A chat at one of the composer's own gates records the
 * compose entry's position, or a nominal 0 on an older log, and the state is what keeps it
 * out.
 */

import type { Event } from "./event.js"
import { artifactKey } from "./outputs/proposal.js"
import { applyEvent } from "./replay.js"
import { emptyTrak, type Trak, type TrakId } from "./trak.js"

/** One thing said: by a person, or by the step. */
export interface Said {
  readonly by: "person" | "step"
  readonly text: string
}

/** One step a person talked with, by the name its document is filed under. */
export interface StepTalk {
  readonly step: number
  readonly name: string
  readonly said: readonly Said[]
}

/**
 * Where the composer last read the trak: the index after the newest turn of its own that
 * finished — a filed answer, or a conversation turn that did not fail. `0` where none has.
 */
const sinceComposer = (log: readonly Event[]): number =>
  log.findLastIndex(
    (e) =>
      e._tag === "ComposerReturned" || (e._tag === "ComposerConversed" && e.failed === undefined),
  ) + 1

/** The step a turn is running at, or standing at the gate of, or `undefined`. */
const stepOf = (t: Trak, gated: boolean): number | undefined => {
  const s = t.state
  if (gated) return s._tag === "AwaitingHuman" ? s.step : undefined
  return s._tag === "AgentWorking" ? s.step : undefined
}

/** The questions the step at `step` last asked before this point, by position. */
const lastAsked = (log: readonly Event[], upTo: number, step: number): readonly string[] => {
  const asked = log
    .slice(0, upTo)
    .findLast((e) => e._tag === "AgentReturned" && e.step === step && e.output.type === "questions")
  return asked?._tag === "AgentReturned" && asked.output.type === "questions"
    ? asked.output.questions.map((q) => q.question)
    : []
}

/** What one event says, at the step it says it to — or nothing. */
const saidAt = (
  log: readonly Event[],
  at: number,
  before: Trak,
  waiting: ReadonlyMap<string, string>,
): readonly [number, readonly Said[]] | undefined => {
  const e = log[at]
  if (e === undefined) return undefined
  if (e._tag === "AgentReturned") {
    // A message with no words says nothing. Skipped here rather than refused by the
    // `message` schema, because a log that already holds one has to go on replaying.
    return e.output.type === "message" && e.output.text.trim() !== ""
      ? [e.step, [{ by: "step", text: e.output.text }]]
      : undefined
  }
  if (e._tag === "MessageDelivered") {
    const step = stepOf(before, false)
    const text = waiting.get(e.id)
    return step === undefined || text === undefined ? undefined : [step, [{ by: "person", text }]]
  }
  if (e._tag !== "HumanActed") return undefined
  const step = stepOf(before, true)
  if (step === undefined) return undefined
  const a = e.action
  if (a._tag === "Chat") return [step, [{ by: "person", text: a.message }]]
  if (a._tag !== "AnswerQuestions") return undefined
  const questions = lastAsked(log, at, step)
  const answered: Said[] = a.answers.flatMap((answer, i) => {
    const question = questions[i]
    return [
      ...(question === undefined ? [] : [{ by: "step" as const, text: question }]),
      { by: "person" as const, text: answer },
    ]
  })
  return [step, a.note === undefined ? answered : [...answered, { by: "person", text: a.note }]]
}

/**
 * The dialogue of every step a person talked with since the composer last answered, in
 * plan order. A step that only spoke — a conversational step nobody answered — is left
 * out: nobody agreed anything with it.
 */
export const dialogueSince = (id: TrakId, log: readonly Event[]): readonly StepTalk[] => {
  const from = sinceComposer(log)
  const by = new Map<number, Said[]>()
  const people = new Set<number>()
  // A message's words are on `MessageWaiting`, and only a person's: a goal's composer
  // writes with `composer: true`, and its words are not an agreement with anyone.
  const waiting = new Map<string, string>()
  let t = emptyTrak(id)
  for (const [at, e] of log.entries()) {
    if (e._tag === "MessageWaiting" && e.composer === undefined) waiting.set(e.id, e.message)
    const found = at >= from ? saidAt(log, at, t, waiting) : undefined
    if (found !== undefined) {
      const [step, said] = found
      by.set(step, [...(by.get(step) ?? []), ...said])
      if (said.some((s) => s.by === "person")) people.add(step)
    }
    t = applyEvent(t, e).trak
  }
  const steps = t.plan?.steps ?? []
  return [...people]
    .toSorted((a, b) => a - b)
    .flatMap((step) => {
      const entry = steps[step]
      const said = by.get(step)
      return entry === undefined || said === undefined
        ? []
        : [{ step, name: artifactKey(entry, step), said }]
    })
}
