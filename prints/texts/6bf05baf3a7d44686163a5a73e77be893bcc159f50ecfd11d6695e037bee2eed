/**
 * What the Change model… picker offers a failed step whose CLI could not run, and what it
 * says — decided here, so the picker draws and decides nothing.
 *
 * **The failed CLI's models are listed and turned off, not left out.** Picking one again
 * is Restart, which already sits on the notice, and the engine refuses it. Leaving them in
 * says why the list is shorter than `models.yaml`.
 *
 * **The CLI is the model's `<cli>/` qualifier**, the wire's own grammar — `modelName.ts`
 * has the rule. Nothing here names a model or a CLI.
 *
 * **Position-relative words, never a step number**, for `format/failure.ts`'s reason: the
 * notice is drawn at the position that failed, and the map draws no numbers to match.
 */

import type { EntryDto, EventDto, ModelsDto } from "../../../api/types"
import { bareName, qualifierOf } from "../../../format/modelName"
import { keyFor } from "../family/rows"

/** One row of the picker: a model, and why it cannot be picked where it cannot. */
export interface SwitchRow {
  readonly model: string
  /** The cause, where the model runs on the CLI that failed. `undefined` is pickable. */
  readonly off: string | undefined
}

export interface SwitchOffer {
  /** `models.yaml` in file order. */
  readonly rows: readonly SwitchRow[]
  /** The rows that can be picked, in the same order — never empty. */
  readonly runnable: readonly string[]
  /** The pick before a person makes one: the file's default where it can run, else the first. */
  readonly first: string
  /** The agents of the later steps that continue this one's conversation, in plan order. */
  readonly followers: readonly string[]
  /** The switch loses a conversation: the failed turn filed one, or the step borrows one. */
  readonly fresh: boolean
}

/** The later entries continuing entry `at`'s conversation, through each other as well. */
const followersOf = (entries: readonly EntryDto[], at: number): readonly string[] => {
  const head = entries[at]
  if (head === undefined) return []
  const keys = new Set([keyFor(head, at)])
  const names: string[] = []
  for (const [i, entry] of entries.entries()) {
    if (i <= at || entry.type !== "agent" || entry.continues === undefined) continue
    if (!keys.has(entry.continues)) continue
    keys.add(keyFor(entry, i))
    names.push(entry.agent)
  }
  return names
}

/** Whether the newest failed turn at `at` had opened a conversation. */
const filedSession = (log: readonly EventDto[], at: number): boolean => {
  let session: string | undefined
  for (const e of log) if (e._tag === "TurnFailed" && e.step === at) session = e.sessionId
  return session !== undefined
}

/**
 * The offer at plan entry `at`, whose turn ran on `from` and failed for `cause` — or
 * `undefined` where there is nothing to pick: no model list yet, or none on another CLI.
 */
export const switchOffer = (
  entries: readonly EntryDto[],
  log: readonly EventDto[],
  at: number,
  from: string,
  cause: string,
  models: ModelsDto | undefined,
): SwitchOffer | undefined => {
  if (models === undefined) return undefined
  const failed = qualifierOf(from)
  const rows = models.allowed.map((model) => ({
    model,
    off: qualifierOf(model) === failed ? cause : undefined,
  }))
  const runnable = rows.filter((r) => r.off === undefined).map((r) => r.model)
  const [head] = runnable
  if (head === undefined) return undefined
  const entry = entries[at]
  return {
    rows,
    runnable,
    first: runnable.includes(models.default) ? models.default : head,
    followers: followersOf(entries, at),
    fresh: filedSession(log, at) || (entry?.type === "agent" && entry.continues !== undefined),
  }
}

/** What the picker says about one pick. */
export interface SwitchWords {
  readonly heading: string
  /** The plate's press, with the ellipsis that says a picker follows. */
  readonly press: string
  /** What it costs, as the picker's one line. */
  readonly says: string
  /** The picker's own press. */
  readonly send: string
  /** The list in a sentence, where only one model can be picked. */
  readonly only: string | undefined
  /** The later steps that follow the pick, in a sentence. */
  readonly follow: string | undefined
  /** That the switch starts the step over, in a sentence. */
  readonly over: string | undefined
}

/** The picker's words for `offer` with `model` picked. */
export const switchWords = (offer: SwitchOffer, from: string, model: string): SwitchWords => {
  const name = bareName(model)
  const [after] = offer.followers
  return {
    heading: "Run this step on another model",
    press: "Change model…",
    says: "Drops this turn’s edits and runs the step again from its brief on the model you pick.",
    send: offer.fresh ? `Start this step over on ${name}` : `Run this step on ${name}`,
    only:
      offer.runnable.length === 1
        ? `${name} is the only model that runs on another CLI than ${qualifierOf(from)}.`
        : undefined,
    follow:
      after === undefined
        ? undefined
        : offer.followers.length === 1
          ? `${after} continues this step, so it runs on ${name} too.`
          : `${offer.followers.join(", ")} continue this step, so they run on ${name} too.`,
    over: offer.fresh
      ? `Starts the step over: the ${qualifierOf(from)} conversation cannot move to ${qualifierOf(model)}.`
      : undefined,
  }
}
