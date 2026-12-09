/**
 * The Compose tab as one thread: the trak's positions in plan order, each with what it
 * raised under it, and the one the trak is working at marked to pin.
 *
 * **Built from what the detail already carries.** A position is a map row (`Band.spot`),
 * and what it raised is the same pairing the step's own pane draws — `filedByTurn` for a
 * step, `composerFiledIn` for a run of the composer — so this tab and the step's tab can
 * never disagree about what a position filed.
 *
 * **The parent's positions only.** A spawn is one row here, as it is one entry of the
 * plan; its pieces' own steps are read on the step's tab, inside the spawn's columns.
 * The ending row is left out: what a finished trak offers is the step tab's finished pane,
 * and a second copy of its presses here would be two doors to one merge.
 */

import type { ComposerOutputDto } from "../../../api/types"
import type { Band, Spot } from "../family/family"
import type { MapRow } from "../family/rows"
import {
  type Answered,
  composerAnswersIn,
  composerFiledIn,
  type Filed,
  filedByTurn,
} from "../filed"

/** One thing a position raised, and whether a person owes it something now. */
export type Raised =
  | { readonly _tag: "Step"; readonly filed: Filed; readonly owed: boolean }
  | {
      readonly _tag: "Composer"
      readonly output: ComposerOutputDto
      readonly answered: Answered | undefined
      readonly owed: boolean
    }

/** One position on the thread, with what it raised in the order it raised it. */
export interface ComposeItem {
  readonly spot: Spot
  readonly raised: readonly Raised[]
  /** The position the trak is working at now — at most one item carries it. */
  readonly pinned: boolean
}

/**
 * What a row raised. Only the newest can be owed, and only while the row is at its gate:
 * every earlier ask was answered or overtaken, which is what folds it.
 */
const raisedAt = (spot: Spot): readonly Raised[] => {
  const { row, trak } = spot
  const gate = row.status === "gate"
  if (row.kind === "step") {
    const filed = filedByTurn(trak.log, row.at, row.turns.length).flatMap((f) =>
      f === undefined ? [] : [f],
    )
    return filed.map((f, i) => ({ _tag: "Step", filed: f, owed: gate && i === filed.length - 1 }))
  }
  const session = row.turns.at(-1)?.session
  const output = composerFiledIn(trak.log, session)
  return output === undefined
    ? []
    : [{ _tag: "Composer", output, answered: composerAnswersIn(trak.log, session), owed: gate }]
}

/** The thread, in plan order, with the running position marked to pin. */
export const composeThread = (bands: readonly Band[]): readonly ComposeItem[] =>
  bands
    .map((band) => band.spot)
    .filter((spot) => spot.row.kind !== "end")
    .map((spot) => ({
      spot,
      raised: raisedAt(spot),
      pinned: spot.row.status === "running",
    }))

/** The words a settled thing folds to: one line, saying what it was and how it ended. */
export const raisedLine = (raised: Raised): string => {
  if (raised._tag === "Composer") {
    const o = raised.output
    switch (o.type) {
      case "proposal":
        return `Proposed a plan · ${o.title}`
      case "questions":
        return `${asked(o.questions.length)}${raised.answered === undefined ? "" : " · answered"}`
      case "finished":
        return `Finished · ${o.reason}`
      case "message":
        return firstLine(o.text)
      case "failed":
        return `Failed · ${firstLine(o.error)}`
    }
  }
  const { output, answered, permitted } = raised.filed
  switch (output.type) {
    case "artifact":
      return `Filed its document${titles(Object.keys(output.sections))}`
    case "stuck":
      return "Could not do the work"
    case "questions":
      return `${asked(output.questions.length)}${answered === undefined ? "" : " · answered"}`
    case "permission":
      return `Asked to run ${output.command}${permitted === undefined ? "" : permitted ? " · allowed" : " · refused"}`
    case "message":
      return firstLine(output.text)
    case "failed":
      return `Failed · ${firstLine(output.error)}`
  }
}

const asked = (n: number): string => `Asked ${String(n)} question${n === 1 ? "" : "s"}`

const firstLine = (text: string): string => text.trim().split("\n")[0] ?? ""

const titles = (sections: readonly string[]): string =>
  sections.length === 0 ? "" : ` · ${sections.join(", ")}`

/**
 * When a row's work began and when it last moved, off the engine's stamps on its turns —
 * `undefined` for a row that has not run, or whose lines carry no stamps.
 */
export const rowSpan = (
  row: Pick<MapRow, "turns">,
): { readonly from: number; readonly to: number } | undefined => {
  const stamps = row.turns.flatMap((t) =>
    t.entries.flatMap((e) => (e.at === undefined ? [] : [e.at])),
  )
  const from = stamps[0]
  const to = stamps.at(-1)
  return from === undefined || to === undefined ? undefined : { from, to }
}
