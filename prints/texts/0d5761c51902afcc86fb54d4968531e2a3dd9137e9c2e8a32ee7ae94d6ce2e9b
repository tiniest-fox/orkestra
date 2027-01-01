/**
 * When a trak last moved, as the one number the list and an open trak both work out — what
 * `useUncommittedFiles` asks for the uncommitted count by. The list has a summary and the
 * trak page a detail, and **the same state of a trak stamps the same from either**, so the
 * two share one answer.
 *
 * **Stamps are ordered**: a later one is a later moment of the trak. So a surface that is a
 * step behind can tell that the other has already asked about something newer.
 *
 * The time is the engine's: the newest line of the trak's log or transcript. A trak nothing
 * holds stamps later than the same trak held, because a turn being stopped can write to the
 * checkout after the last line about it.
 *
 * Kind `pure`.
 */

import type { TrakDetailDto, TrakSummaryDto } from "../api/types"

const stampOf = (moved: number, held: boolean): number => moved * 2 + (held ? 0 : 1)

const newest = (lines: readonly { readonly at?: number }[]): number =>
  lines.reduce((at, line) => Math.max(at, line.at ?? 0), 0)

export const summaryStamp = (trak: TrakSummaryDto): number => stampOf(trak.moved ?? 0, trak.running)

export const detailStamp = (trak: TrakDetailDto): number =>
  stampOf(Math.max(newest(trak.log), newest(trak.transcript)), trak.custody.holder !== undefined)
