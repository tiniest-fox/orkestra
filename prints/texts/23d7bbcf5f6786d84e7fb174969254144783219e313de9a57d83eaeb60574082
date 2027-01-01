/**
 * Which rows the list asks for the step's file count, and when each one asks again.
 *
 * **Only a row that draws the context ring asks.** The count sits beside the ring, and the
 * ring is drawn where a trak stands at a position somebody is working — `contextShare`. A
 * merged or closed trak has no uncommitted work worth a `git diff`, and a list of finished
 * traks would otherwise cost one per row.
 *
 * **A row asks again when its trak moves, not when the list polls.** The list re-reads
 * on every stream frame and every fifteen seconds, and asking git for each trak on each of
 * those is the cost this file exists to avoid. The stamp is when the trak last moved
 * (`checkoutStamp.ts`), so a trak at rest stamps the same on every poll and asks once; the
 * commit at the end of a step sweeps its answer through the stream.
 *
 * Kind `pure`.
 */

import type { TrakSummaryDto } from "../../api/types"
import { summaryStamp } from "../../format/checkoutStamp"
import { contextShare } from "./contextShare"

export interface StepFilesAsk {
  readonly id: string
  readonly stamp: number
}

export const stepFilesAsks = (traks: readonly TrakSummaryDto[]): readonly StepFilesAsk[] =>
  traks
    .filter((trak) => contextShare(trak) !== undefined)
    .map((trak) => ({ id: trak.id, stamp: summaryStamp(trak) }))
