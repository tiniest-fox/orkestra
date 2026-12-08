/**
 * Which rows the list asks for the step's file count, and when each one asks again.
 *
 * **Only a row that draws the context ring asks.** The count sits beside the ring, and the
 * ring is drawn where a trak stands at a position somebody is working — `contextShare`. A
 * merged or closed trak has no uncommitted work worth a `git diff`, and a list of finished
 * traks would otherwise cost one per row.
 *
 * **A row asks again when its summary moves, not when the list polls.** The list re-reads
 * on every stream frame and every fifteen seconds, and asking git for each trak on each of
 * those is the cost this file exists to avoid. The stamp is what of the summary moves when
 * an agent does something: the state, whether anything holds the trak, how long the newest
 * stretch of its transcript is, and what its context window holds — the last two move
 * with every call a running turn makes. A trak at rest stamps the same on every poll, so
 * it asks once; the commit at the end of a step sweeps its answer through the stream.
 *
 * Kind `pure`.
 */

import type { TrakSummaryDto } from "../../api/types"
import { contextShare } from "./contextShare"

export interface StepFilesAsk {
  readonly id: string
  readonly stamp: string
}

const stampOf = (trak: TrakSummaryDto): string => {
  const held = trak.context?.held
  const used =
    held === undefined
      ? 0
      : held.inputTokens + held.cacheReadTokens + held.cacheWriteTokens + held.outputTokens
  return [
    trak.state._tag,
    String(trak.running),
    String(trak.activity?.length ?? 0),
    String(used),
  ].join(":")
}

export const stepFilesAsks = (traks: readonly TrakSummaryDto[]): readonly StepFilesAsk[] =>
  traks
    .filter((trak) => contextShare(trak) !== undefined)
    .map((trak) => ({ id: trak.id, stamp: stampOf(trak) }))
