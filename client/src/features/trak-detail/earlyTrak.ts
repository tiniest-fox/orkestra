/**
 * What an opened trak draws before the engine answers, read off the lists the host handed
 * over. `undefined` for an address they cannot answer.
 *
 * **A piece opens inside its parent, as it does live**: the header is the parent's, and the
 * step bar and the card are the piece's. A piece is named by the parent's address with a
 * `?spot=`, or by its own address, which the loaded page redirects.
 *
 * **The words after the id are the row's own** — `rowWords` over the same forge answer — so
 * the header never disagrees with the row it was opened from.
 */

import type { TrakSummaryDto } from "../../api/types"
import { type AgentMark, agentGlyph } from "../../format/glyph"
import { mayDrive } from "../../format/sharing"
import type { TrakLabel } from "../../format/trakLabel"
import type { HandedLists } from "../../slots"
import { ownerLogin } from "../traks-list/faces"
import { drawnFrom } from "../traks-list/handed"
import { rungsOf } from "../traks-list/pullRung"
import { rowWords } from "../traks-list/waitingRow"
import { earlyCard, type EarlyCardOf } from "./earlyCard"
import type { MapRow } from "./family/rows"

export interface EarlyTrak {
  readonly name: string
  readonly id: string
  readonly standing: TrakLabel
  /** The owner's login where the viewer is somebody else. */
  readonly owner: string | undefined
  /** The agent taking a turn and its mark; `undefined` where the list names none. */
  readonly agent: string | undefined
  readonly mark: Pick<MapRow, "mark" | "status" | "tone"> | undefined
  readonly instruction: string | undefined
  readonly card: EarlyCardOf | undefined
  /** Whether the card's presses are the viewer's to make. */
  readonly drives: boolean
}

const NOTHING_LIVE = { list: undefined, forge: undefined, memory: new Map(), files: new Map() }

/** The row the header names, and the one whose position is on screen. */
const rowsAt = (
  traks: readonly TrakSummaryDto[],
  id: string,
  spot: string | undefined,
): readonly [TrakSummaryDto, TrakSummaryDto] | undefined => {
  const named = traks.find((trak) => trak.id === id)
  if (named === undefined) return undefined
  const parent = traks.find((trak) => trak.id === named.parent?.id)
  if (parent !== undefined) return [parent, named]
  // A bare id from the list, or a position key, which leads with its trak's id.
  const piece = traks.find(
    (trak) =>
      trak.parent?.id === id && (spot === trak.id || spot?.startsWith(`${trak.id}:`) === true),
  )
  return [named, piece ?? named]
}

const markOf = (agents: readonly AgentMark[], agent: string | undefined): EarlyTrak["mark"] =>
  agent === undefined
    ? undefined
    : { mark: agentGlyph(agents, agent), status: "running", tone: "working" }

export const earlyTrak = (
  handed: Partial<HandedLists>,
  id: string,
  spot: string | undefined,
): EarlyTrak | undefined => {
  const { list, forge, memory, asked } = drawnFrom(NOTHING_LIVE, handed)
  const rows = rowsAt(list?.traks ?? [], id, spot)
  if (list === undefined || rows === undefined) return undefined
  const [named, here] = rows
  const rungs = rungsOf(list.traks, forge, asked, memory)
  const owner = ownerLogin(named, list.people)
  const { label, tone } = rowWords(named, rungs.get(named.id), owner)
  return {
    name: named.title ?? named.description,
    id: named.id,
    standing: { label, tone },
    owner,
    agent: here.agent,
    mark: markOf(handed.agents ?? [], here.agent),
    instruction: here.instruction,
    card: earlyCard(here, rungs.get(here.id)?.pull?.state ?? "unknown"),
    drives: mayDrive(here.level),
  }
}
