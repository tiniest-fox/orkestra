/**
 * A trak row's leading square: `components/Plate` through `TrakMark` — the same box the
 * map's `StepMark` wears, at 24px with a 14px glyph and a 4px radius — with a mark on three
 * of its corners. `ModeBadge` puts the run mode on the bottom right, a sandboxed trak wears
 * `CloudDisc` on the top right, and a row the viewer does not own wears its owner's face on
 * the top left, at 14px, ringed by `Avatar` itself so the ring hugs the disc. A finished
 * root auto-merge is still merging wears a blue merge disc on the bottom left — never the
 * bottom right, which is the run mode's whether or not it draws — read off `autoMerging`,
 * the same predicate that files the row under *Waiting*.
 *
 * Every mark overhangs the square rather than growing it, so a row with marks is the
 * height of one without.
 */

import type { ReactNode } from "react"
import { GitMerge } from "lucide-react"
import type { TrakSummaryDto } from "../../api/types"
import type { AgentMark } from "../../format/glyph"
import Avatar from "../../components/Avatar"
import CloudDisc from "../../components/CloudDisc"
import type { Tone } from "../../format/tone"
import ModeBadge from "./ModeBadge"
import type { Rung } from "./pullRung"
import TrakMark from "./TrakMark"
import { autoMerging } from "./waitingRow"

const RowSquare = ({
  trak,
  tone,
  rung,
  agents,
  owner,
}: {
  readonly trak: TrakSummaryDto
  /** The status line's tone, which the plate wears too. */
  readonly tone: Tone
  readonly rung: Rung | undefined
  readonly agents: readonly AgentMark[]
  /** The owner's login on a row the viewer does not own — `ownerLogin`; absent draws no face. */
  readonly owner: string | undefined
}): ReactNode => (
  <span className="relative shrink-0" title={owner === undefined ? undefined : `@${owner}’s trak`}>
    <ModeBadge mode={trak.mode}>
      <TrakMark trak={trak} tone={tone} rung={rung} agents={agents} />
    </ModeBadge>
    {owner !== undefined && (
      <span className="absolute -top-1.5 -left-1.5">
        <Avatar who={owner} size="xs" monogram ring />
      </span>
    )}
    {autoMerging(trak, rung) && (
      <span
        role="img"
        aria-label="Auto-merge"
        className="absolute -bottom-1.5 -left-1.5 flex size-4 items-center justify-center rounded-pill bg-surface ring-1 ring-border"
      >
        <GitMerge size={10} aria-hidden className="text-tone-working" />
      </span>
    )}
    {trak.sandboxed === true && (
      <span className="absolute -top-1.5 -right-1.5">
        <CloudDisc label="Runs in a sandbox" />
      </span>
    )}
  </span>
)

export default RowSquare
