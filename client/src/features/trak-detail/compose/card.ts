/**
 * What one position's card on the Compose thread looks like, decided once for every card.
 *
 * **The size of a card is its state.** A position that needs a person, is running, or
 * stopped is an open card; one that ran is one line; one nothing has reached is a dashed
 * line. A spawn is a line whatever its state: its pieces' own steps are read on the step's
 * tab, so an open card would have nothing of its own to hold.
 */

import { groupEntries, withoutEndedPauses, workOnly } from "../../../format/transcriptRows"
import type { MapRow } from "../family/rows"

/** How a card is drawn: open, one line, or the dashed line of a step nothing has reached. */
export type CardShape = "open" | "line" | "ghost"

export const cardShape = (row: MapRow): CardShape => {
  if (row.status === "todo" || row.status === undefined) return "ghost"
  if (row.pieces !== undefined) return "line"
  return row.status === "running" || row.status === "gate" || row.status === "failed"
    ? "open"
    : "line"
}

/**
 * The key a card leads with — `3-build`, the name its document files under, and `3-spawn`
 * for a spawn, whose title is a count. A composer's run is `orchestrator` or `orchestrator again`.
 */
export const cardKey = (row: Pick<MapRow, "kind" | "at" | "title" | "pieces">): string =>
  row.kind !== "step"
    ? row.title
    : `${String(row.at)}-${row.pieces === undefined ? row.title : "spawn"}`

/**
 * The words beside the key: the composer's label, else the first line of the instruction —
 * or of the composer's caption, on a run of the composer — which every trak logged before
 * the label existed has. The card truncates either.
 */
export const cardTitle = (row: Pick<MapRow, "label" | "caption">): string =>
  row.label ?? row.caption.trim().split("\n")[0] ?? ""

/** How many groups of the running turn's activity an open card holds. */
const GROUPS = 3

/**
 * The newest groups of a row's newest turn, as the step tab's activity rows draw them —
 * `live` keeps a pause the turn is still in, as the step tab does.
 */
export const recentGroups = (
  row: Pick<MapRow, "turns">,
  live: boolean,
): ReturnType<typeof groupEntries> =>
  withoutEndedPauses(groupEntries(workOnly(row.turns.at(-1)?.entries ?? [])), live).slice(-GROUPS)
