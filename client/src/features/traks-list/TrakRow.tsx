/**
 * One trak, as three lines: the body of work, what it is doing now, and how that is
 * going — in the order a reader asks them.
 *
 *     ┌────┐  Move the commit to the end of a step
 *     │ ◉  │  Move the commit to the end of the step, after checks pass
 *     └────┘  Working…                  ⟋ Read, searched, and edited
 *
 * The top line is the plan's title, and the request only until there is one — a title
 * is a name and a request is a paragraph, and a list of paragraphs is unreadable. It is
 * rewritten by every composer turn, so a trak that gets re-cut is renamed here.
 *
 * The middle line is the composer's own instruction for the step that is running, and
 * it is a better answer to *what is happening* than a state word can be — "Working…"
 * is true of half a list at once. Ten of the twenty-one states carry no step and so no
 * instruction: everything before a plan exists, everything coming to rest and
 * everything at rest. **Those rows are two lines, and the list is deliberately not
 * padded back to a uniform height** — the short rows are the ones with less to say.
 *
 * **A trak with pieces still out is one line, and the pieces are the band beneath it**
 * (`TrakBand`). The line is the title alone: the instruction is the parent's, which the
 * pieces each restate in their own words, and nothing on the row counts them. **The band
 * is what decides it, not the state** — a parent that failed or came back to work over
 * pieces still out collapses too, and a parent whose pieces have all landed is an
 * ordinary three-line row with nothing beneath it and nothing marking it as having been
 * a spawn.
 *
 * **The square says who, but only while somebody is working.** A row mid-turn wears its
 * agent's own mark with the segment travelling the plate's edge; every other row wears the
 * state glyph it always has. `TrakMark` decides it and carries the argument.
 *
 * **The head borrows nothing from its band.** A group sits in the furthest-up section any
 * member is in (`sections.ts`), so this row can stand under *Needs you* while its own
 * state is `AwaitingChildren` — and it still draws its own label, its own action and its
 * own activity, because a state is said once, by the plate on the trak it belongs to.
 * Nothing here names the piece that pulled the group up and nothing here counts the
 * pieces: what needs you is the column wearing the amber plate, one press away through
 * its own link. The cost is a group in *Needs you* with no action beside it, which was
 * weighed against a head that spoke for its pieces and taken knowingly.
 *
 * **The trailing slot is `RowTrailing`'s**: the press or the activity line, the ring on the
 * rows spending the most, and the way in. It is its own file because a row over the
 * hundred-line limit is the rule saying the slot had become a component.
 *
 * **No custody mark**, and the cost is worth naming rather than discovering: a trak that
 * says it is working with nothing holding it — a run that died mid-turn — now draws exactly
 * like a healthy one, because the activity line it would otherwise be missing is also
 * absent on a trak whose agent has simply not written anything yet.
 *
 * **The shape of the row is `Row`'s; what fills it is this file's.** Padding, the hover
 * tint and the four slots live there — the tone chip, the three lines, the action and
 * the band are the parts that know what a trak is.
 *
 * The leading square is `RowSquare`: the state's plate with the run mode, the sandbox
 * and, on a row the viewer does not own, the owner's face on its corners.
 *
 * **A shared root wears the faces of the people it is shared with after its title** —
 * `FaceStack`, three on a desk and two on a phone before a `+n`. The logins come from the
 * list's `people`; a surface that passes none draws no faces.
 *
 * **A row the viewer does not own wears its owner's face on the square's top-left
 * corner**, at 14px, and the owner is left out of the faces after the title. The row
 * keeps its height: the face overhangs the square as the mode's disc does. A gate on such
 * a row that the viewer cannot drive is the owner's — `ownersGate` — so it reads *Waiting
 * on @owner* in `neutral` and offers no press.
 *
 * **The whole row is the click target, through one link.** The title's `::after`
 * covers the row, so hovering anywhere is hovering the link and the tint is telling
 * the truth — a row that lit up and did nothing when clicked would be worse than no
 * hover at all. One `<a>` in the markup rather than a wrapper, because the press
 * on the right has to stay clickable and an `<a>` inside an `<a>` is not markup;
 * it sits above the overlay on `z-10` instead, which `Row` gives its trailing slot.
 * The cost is that the row's text cannot be selected with a drag — the overlay takes
 * the gesture.
 */

import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { Target } from "lucide-react"
import Row from "../../components/Row"
import type { PersonDto, TrakSummaryDto } from "../../api/types"
import type { AgentMark } from "../../format/glyph"
import FaceStack from "../../components/FaceStack"
import { facesShown, ownerLogin, sharedLogins } from "./faces"
import { withoutWorktree } from "../../format/paths"
import { latestActivity } from "../../format/transcriptRows"
import { rungMerged, type Rungs } from "./pullRung"
import { rowAction } from "./rowAction"
import RowSquare from "./RowSquare"
import RowTrailing from "./RowTrailing"
import StatusLine from "./StatusLine"
import TrakBand from "./TrakBand"
import TrakStrip from "./TrakStrip"
import { ownersGate, rowWords } from "./waitingRow"

/** What a screen that never asks the forge looks its rows up in: no rung for any of them. */
const UNASKED_RUNGS: Rungs = new Map()

/**
 * What the live log would draw last, in the log's own words — `latestActivity`. The
 * checkout comes off each path first, so a background job's command reads from its verb
 * rather than from ninety characters of worktree prefix.
 */
const activityOf = (trak: TrakSummaryDto) =>
  trak.activity === undefined
    ? undefined
    : latestActivity(
        trak.activity.map((entry) => withoutWorktree(entry, trak.worktreePath)),
        trak.envelope,
      )

const TrakRow = ({
  trak,
  band,
  rungs,
  agents,
  phone,
  stacked,
  people,
  files,
  open = false,
}: {
  readonly trak: TrakSummaryDto
  readonly band: readonly TrakSummaryDto[]
  /** What the forge says about the finished branches on this page, by trak id — this
   *  row's, and its band's. `undefined` where the screen never asks the forge (the goal
   *  screen, the palette): Archive's line is neutral there, as on a rung that has not
   *  heard back (`rungMerged`), and unlike a missing rung, which is an answer. */
  readonly rungs: Rungs | undefined
  /** The library, for the mark a row mid-turn wears — `TrakMark`. */
  readonly agents: readonly AgentMark[]
  /** Below the breakpoint the trailing slot is a chevron, never a button, and the band
   *  is `TrakStrip`. A prop rather than the hook, so the row stays a view. */
  readonly phone: boolean
  /** A drawer is open over the list, so the band draws one piece per row — `TrakBand`. */
  readonly stacked: boolean
  /** Who a shared root's `sharedWith` names — the list's `people`. Absent draws no faces. */
  readonly people?: readonly PersonDto[] | undefined
  /** Each row's uncommitted file count, by trak id — `useStepFiles`. `undefined` where the
   *  screen never asks (the goal screen, the palette), which draws no count. */
  readonly files: ReadonlyMap<string, number> | undefined
  /** This trak is open in the drawer — `Row`'s `open`. Absent where no drawer is beside it. */
  readonly open?: boolean
}): ReactNode => {
  const asked = rungs ?? UNASKED_RUNGS
  const rung = asked.get(trak.id)
  // The rung is the whole answer where there is one — the same value the pile and the
  // glyph are read off, so the three cannot say different things about one row — and a
  // wait beats it unless the wait is on this very pull request going in. Whichever leads,
  // the other is the aside. `waitingRow` carries why.
  const owner = ownerLogin(trak, people)
  const { label, tone, aside } = rowWords(trak, rung, owner)
  // Composed above the switch rather than inside it, as custody is: `rowAction` is a
  // fact about the state, and a held trak's *Archive* is the one press this list must
  // not raise — it would drop the step the row says is waiting.
  // A gate the viewer cannot drive is its owner's to answer, so the row offers no press.
  const action =
    trak.waiting === undefined && !ownersGate(trak, rung) ? rowAction(trak.state) : undefined
  const name = trak.title ?? trak.description
  const collapsed = band.length > 0
  const activity = activityOf(trak)

  return (
    <Row
      open={open}
      leading={<RowSquare trak={trak} tone={tone} rung={rung} agents={agents} owner={owner} />}
      trailing={
        <RowTrailing
          trak={trak}
          name={name}
          phone={phone}
          action={action}
          activity={activity}
          merged={rungs === undefined ? undefined : rungMerged(rung)}
          files={files?.get(trak.id)}
        />
      }
      below={
        collapsed &&
        (phone ? (
          <TrakStrip pieces={band} of={name} parent={trak.id} rungs={asked} agents={agents} />
        ) : (
          <TrakBand
            pieces={band}
            of={name}
            parent={trak.id}
            rungs={asked}
            agents={agents}
            stacked={stacked}
          />
        ))
      }
    >
      {/* A trak a goal opened wears the goal's target before its title, in the accent,
          wherever it is filed — the same glyph the goal's banner wears. */}
      <span className="flex min-w-0 items-center gap-1.5">
        {trak.goal !== undefined && (
          <Target
            size={12}
            role="img"
            aria-label="Opened by a goal"
            className="shrink-0 text-accent"
          />
        )}
        <Link
          to="/traks/$id"
          params={{ id: trak.id }}
          className="min-w-0 truncate text-base font-medium text-fg after:absolute after:inset-0"
        >
          {name}
        </Link>
        <FaceStack
          logins={sharedLogins(trak.sharedWith, people, trak.owner)}
          max={facesShown(phone)}
          size="sm"
        />
      </span>

      {!collapsed && trak.instruction !== undefined && (
        <span className="truncate text-sm text-fg-muted">{trak.instruction}</span>
      )}

      {!collapsed && label !== undefined && <StatusLine label={label} tone={tone} aside={aside} />}
    </Row>
  )
}

export default TrakRow
