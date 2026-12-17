/**
 * What the agent did at one position, turn by turn, and what it filed at the end.
 *
 * **One chronology, and each turn is a section of it.** The log runs top to bottom, each
 * turn after the first headed by the reason it ran, and each turn's document at the end of
 * that turn — which is where it happened, so it is where it is read.
 * Not above the log, and not docked to the pane's edge, which would separate it from the
 * turn that wrote it. `TurnSection` carries what a second turn changed and why.
 *
 * **One gap, 8px, between everything in this pane.** A tool row, a message, the reason a
 * turn ran, a delegation, a filed document, the effects card and the stopped notice are all
 * the same distance from their neighbour, and each keeps whatever padding it has inside its
 * own box — an element that spaces itself out here is the one spaced unlike the rest.
 * **The lists nested inside a row are the exception and stay tight** — an opened run's
 * paths and a delegation's own log are the contents of one row rather than entries in this
 * chronology, and a forty-call run spaced like the pane is three screens.
 *
 * **An element drawn into both takes a margin of its own, and `AgentMessage` is the only
 * one.** The rule above assumes each element has one container, so the container can own
 * the spacing; the bubble has two, and they disagree by design — this list gives 8px, a
 * delegation card's gives none. Nothing either container can be told fixes that, so the
 * element carries a small margin and reads as a compromise in both. **The test for a
 * second such element is whether it is drawn inside a nested list as well as here** — not
 * whether it would look better with more air, which is what the rule exists to refuse.
 *
 * **No panel and no heading.** The bar above already says which position this is, so a
 * bordered surface titled *Transcript* would be the drawer saying it a third time.
 */

import type { ComponentProps, ReactNode } from "react"
import type {
  AgentDto,
  CheckRunDto,
  EventDto,
  TrakDetailDto,
  StepOutputDto,
} from "../../../api/types"
import type { Answering } from "../useAnswer"
import { runOf } from "../checks/check"
import ComposerOutputView from "./output/ComposerOutputView"
import type { PlanGate } from "../cards/plan/ProposalCard"
import { type HandOffBase, openedOn } from "../cards/plan/handOff"
import EffectsCard from "./output/EffectsCard"
import {
  approvedAt,
  askedByTurn,
  atStep,
  type ComposerFiled,
  composerEndedIn,
  composerEnvelopesIn,
  composerFiledByTurn,
  composerWhyIn,
  effectsAt,
  endedAt,
  envelopesAt,
  filedAt,
  filedByTurn,
  type Filed,
  settledByTurn,
  turnEndings,
  whyRan,
} from "../filed"
import QuestionsCard from "../cards/questions/QuestionsCard"
import type { MapRow } from "../family/rows"
import { type Section, spokenBelow, stepSections } from "./turns"
import type { Stopping } from "../useStop"
import type { StoppingJob } from "../useStopJob"
import TurnSection from "./TurnSection"
import { turnSpends } from "../tokens/usage"
import WhyRan from "./output/WhyRan"
import ApprovedBand from "../cards/gate/ApprovedBand"
import NoteBand from "../cards/gate/NoteBand"
import type { GateNote } from "../useNote"
import { faceFor, type Viewer } from "../viewer"

type Questions = Extract<StepOutputDto, { type: "questions" }>

/** Narrows a filed output to a question it asked — `findLast`'s guard for the foot form. */
const isQuestions = <T extends { readonly type: string }>(o: T): o is T & Questions =>
  o.type === "questions"

/**
 * The answer form at the foot, once a prose reply has taken the question card's slot: at a
 * question gate the form leaves the card the reply pushed up the transcript and stands below
 * the reply, so the thing a person acts on is the newest thing at the position.
 */
const footForm = (
  /** The newest question asked here, where a prose reply is newer than it. */
  questions: Questions | undefined,
  answering: Answering | undefined,
  /** Who the ask waits on, for a viewer who may not answer it — the same card, read-only. */
  waitingOn: ReactNode,
): ReactNode =>
  questions !== undefined && (answering !== undefined || waitingOn !== undefined) ? (
    <QuestionsCard
      questions={questions}
      answering={answering}
      waitingOn={waitingOn}
      head="Your answers"
    />
  ) : undefined

/**
 * The index of the last section that filed something or asked the owner for a server, or
 * `fallback` where none did. An ask counts: a server request's answers go on its card, never
 * on a document an earlier turn filed.
 */
const newestFiled = (
  outputs: readonly unknown[],
  asked: readonly unknown[],
  fallback: number,
): number =>
  outputs.reduce<number>(
    (newest, filed, i) => (filed === undefined && asked[i] === undefined ? newest : i),
    fallback,
  )

/** A list read per ending, laid out per section — `undefined` where a section has no ending. */
const bySection = <T,>(
  sections: readonly Section[],
  xs: readonly T[],
): readonly (T | undefined)[] => sections.map((s) => (s.end === undefined ? undefined : xs[s.end]))

/** How each turn at a row ended — by position at a step, by its endings at a run of the composer. */
const endingsOf = (log: readonly EventDto[], { kind, at, turns, ends }: MapRow) =>
  kind === "step" ? endedAt(log, at, turns.length) : composerEndedIn(log, ends, turns.length)

/** The words the cards below a position's log say, so the log does not say them again. */
const spokenIn = (
  outputs: readonly (Filed | undefined)[],
  composed: readonly (ComposerFiled | undefined)[],
): ReadonlySet<string> =>
  spokenBelow([
    ...outputs.flatMap((f) => (f === undefined ? [] : [f.output])),
    ...composed.flatMap((c) => (c === undefined ? [] : [c.output])),
  ])

/**
 * What one turn of a run of the composer returned, as the card at the end of its section.
 *
 * The gate's slots and its mark reach the newest return alone, as a step's presses reach
 * its newest document: every return above it is a turn the next one answered. So do the
 * traks and goal the run opened, which only its last answer can have handed off.
 */
const composerCard = (
  filed: ComposerFiled | undefined,
  newest: boolean,
  slots: Pick<
    ComponentProps<typeof ComposerOutputView>,
    "actions" | "answering" | "planning" | "waitingOn" | "atGate" | "agents" | "handOffBase"
  > & { readonly opened: ReturnType<typeof openedOn> },
): ReactNode => {
  if (filed === undefined) return undefined
  const { actions, answering, planning, waitingOn, atGate, agents, handOffBase, opened } = slots
  return newest ? (
    <ComposerOutputView
      output={filed.output}
      {...{ actions, answering, planning, waitingOn, atGate, agents, handOffBase }}
      answered={filed.answered}
      {...opened}
    />
  ) : (
    <ComposerOutputView
      output={filed.output}
      planning={undefined}
      atGate={undefined}
      answered={filed.answered}
      agents={agents}
      handOffBase={handOffBase}
      opened={undefined}
      goalOpened={undefined}
    />
  )
}

/**
 * Who approved the document a step filed, as its card's band — nothing on a trak whose
 * root was never shared, where every press is the owner's, and nothing at a run of the
 * composer, whose gate records no position of its own.
 */
const approvedBand = (log: readonly EventDto[], row: MapRow, viewer: Viewer): ReactNode => {
  const press = row.kind === "step" ? approvedAt(log, row.at) : undefined
  const face = press === undefined ? undefined : faceFor(viewer, press)
  return press === undefined || face === undefined ? undefined : (
    <ApprovedBand face={face} at={press.at} />
  )
}

/** The newest document's band: the note waiting at its gate, or once it has gone by, who approved it. */
const bandOf = (
  log: readonly EventDto[],
  row: MapRow,
  viewer: Viewer,
  noted: GateNote | undefined,
): ReactNode => (noted === undefined ? approvedBand(log, row, viewer) : <NoteBand note={noted} />)

/**
 * What each section of a row draws, read off the log per ending and laid out per section.
 *
 * Its own function because the pairing is one decision: every list below is indexed by
 * the same sections, and a list laid out any other way puts a card beside rows it did not
 * come from.
 */
const perSection = (
  log: readonly EventDto[],
  row: MapRow,
  viewer: Viewer & Pick<TrakDetailDto, "serverRequests">,
) => {
  const { turns, at, kind } = row
  const isStep = kind === "step"
  /**
   * One entry per ending, each carrying whatever that turn filed.
   *
   * Longer than `turns` where the log knows about a turn the transcript does not. No
   * document is dropped on the way to being placed, because `sections` gives every ending
   * a section of its own, rows or none.
   */
  const filed = isStep ? filedByTurn(log, at, turns.length) : []
  /** What each turn asked the owner for, placed as `outputs` is — `askedByTurn`. */
  const askedPerEnding = isStep
    ? askedByTurn(log, at, turns.length, viewer, row.status === "gate")
    : []
  /**
   * How each turn ended, where a `TurnFailed` closed one — the fold for the two rows the
   * provider wrote, and the line that stands in their place.
   *
   * **Read per turn off the log, which is what makes it survive a restart.** It was one
   * error string handed down from the page and aimed at whichever turn was last, which
   * only held while the trak's state was still `Failed`: a restart moved the state on, the
   * string arrived `undefined`, and both the fold and the notice went with it. The log
   * still knows, and knows which turn.
   *
   * Keyed by the row's endings for a run of the composer — the same split
   * `composerFiledByTurn` takes and for the same reason.
   *
   * And `spends`: what each turn spent and whether a person stopped it — the same list read a fourth
   * time, keyed exactly as `endings` is, so the stamp lands on the turn that earned it.
   */
  const [endedPerEnding, spentPerEnding] = [endingsOf(log, row), turnSpends(log, row)]
  /**
   * Which turn, which ending and which cause each section draws, joined by the engine's
   * stamps — `stepSections` — so a turn stopped before its CLI spawned is a section with no
   * rows rather than the reason every later card sits one section off. A step's endings are
   * read off its position; a run of the composer's are the ones `rows.ts` attributed to it.
   */
  const ends = isStep ? turnEndings(log, atStep(at)) : row.ends
  const sections = stepSections(turns, log, ends)
  /** Why turn `n` ran — `whyRan` at a step, `composerWhyIn` over a run's endings. */
  const why = (n: number) => (isStep ? whyRan(log, at, n) : composerWhyIn(log, row.ends, n))
  const outputs = bySection(sections, filed)
  /** What each turn of a run of the composer returned, beside the answers it was given. */
  const composed = bySection(sections, isStep ? [] : composerFiledByTurn(log, row.ends))
  const asked = bySection(sections, askedPerEnding)
  const endings = bySection(sections, endedPerEnding)
  const spends = bySection(sections, spentPerEnding)
  // The window after the last ending, unless a turn already draws its cause as a heading.
  const pending = sections.some((s) => s.cause === ends.length) ? undefined : why(ends.length)
  /**
   * How each turn's check came out, off the log — the account that outlives every restart,
   * and the only thing that can say which document the daemon's one run judged.
   */
  const settled = bySection(sections, isStep ? settledByTurn(log, at, turns.length) : [])
  return { filed, sections, outputs, composed, asked, endings, spends, settled, pending, why }
}

/**
 * The presses a section is handed, or the same five empty — see the comment at the call.
 *
 * `atGate` and `cancelling` are required-and-nullable rather than optional, so the empty
 * case names them: under `exactOptionalPropertyTypes` an omitted key is not an absent
 * value, and spreading `{}` would fail to type rather than draw nothing.
 */
type Presses = Pick<
  ComponentProps<typeof TurnSection>,
  "actions" | "answering" | "waitingOn" | "atGate" | "approved" | "cancelling"
>
const NO_PRESSES: Presses = {
  actions: undefined,
  answering: undefined,
  waitingOn: undefined,
  atGate: undefined,
  approved: undefined,
  cancelling: undefined,
}
const pressesAt = (here: boolean, presses: Presses): Presses => (here ? presses : NO_PRESSES)

const TurnsView = ({
  row,
  log,
  viewer,
  worktree,
  running,
  check,
  actions,
  answering,
  planning,
  waitingOn,
  failure,
  agents,
  handOffBase,
  cancelling,
  stopJob,
  noted,
}: {
  /**
   * The position, as `rows.ts` computed it: its turns, its index, whether it is a step or
   * a run of the composer, and what happened at its gate.
   *
   * **One value rather than one prop per fact, and the difference is what a dropped fact
   * does.** `kind` was optional with a `"step"` default for one commit; `DrawerPane` never
   * passed it and every compose row silently drew no output, which on this surface is
   * indistinguishable from a run that produced nothing. The two gate marks were each an
   * optional prop threaded through six components, and a hop that forgot one drew no
   * band and failed no check. A fact read off the row cannot be forgotten by a caller,
   * and a fact `rows.ts` adds reaches here without a hop being edited.
   *
   * `kind` picks which question to ask the log rather than which component to draw: a
   * step's output is joined by `step`, a composer run's by its endings (`row.ends`), because
   * `ComposerReturned` carries no position at all.
   */
  readonly row: MapRow
  /** The trak's log — what a position filed and why it ran again are read off it. */
  readonly log: readonly EventDto[]
  /**
   * Who is looking, with the server requests the trak whose turns these are sends its owner
   * alone — the owner's login for anyone else, whose answer an ask waits on, and the faces a
   * message and an approval wear. Required, for `handOffBase`'s reason: a hop that dropped
   * it would draw a step asking its owner as no wait at all.
   */
  readonly viewer: Viewer & Pick<TrakDetailDto, "serverRequests">
  /**
   * The checkout these turns ran in, so a path a call names is drawn relative to it.
   *
   * Passed through rather than read here: it belongs to the trak whose transcript this
   * is, and at a piece's step that is the piece rather than the parent. `TurnSection`
   * carries what is done with it. Absent before a worktree exists.
   */
  readonly worktree: string | undefined
  /**
   * Whether this position's last turn is the one something is driving right now —
   * custody held **and** this row running, both read by the caller off the trak whose
   * turns these are.
   *
   * **The only thing that lets a duration count up**, and it takes both halves. Custody
   * rather than the state, because a crashed run stays `AgentWorking` with nobody holding
   * it and a row counting up under one is a lie that never stops; the row's status as
   * well, because custody is the *trak's* and a reader scrolled back to an earlier
   * position would otherwise watch that position's dead last call count up. Only the last
   * turn of it gets this — every turn above has ended, whatever its last line looks like.
   *
   * Required rather than defaulted, for the reason `kind` is: a caller that forgot it
   * would draw a pane that silently never shows a duration, which on this surface is
   * indistinguishable from a trak nobody is driving.
   */
  readonly running: boolean
  /**
   * The newest check the daemon ran on the trak whose turns these are — its own memory,
   * not anything replayed, and the only thing that carries live output.
   *
   * Passed whole rather than narrowed by the caller, because two questions have to be
   * asked of it and only this file can ask either: whether it is *this* position's, and
   * whether it belongs to the newest document here. `check.ts` carries the second.
   *
   * Absent for every trak whose steps declare no check, which is half the agents here.
   */
  readonly check?: CheckRunDto
  /**
   * The gate's presses, for the card at the end of this position's log.
   *
   * Passed down rather than decided here: what a state offers is `controls.ts`, and a
   * hook that spends money belongs to the page. This view only knows where the slot is —
   * which is the last thing in the chronology, because that is the thing being decided
   * about.
   *
   * **One slot, offered to both ends, and only one of them can be drawn.** A position is
   * either a step or a run of the composer: `composed` is empty on a step and `outputs`
   * on a compose, so the press lands on whichever card exists. Deciding
   * here which of the two to hand it to would be this view holding a second opinion about
   * a question `controls.ts` has already answered from the state.
   */
  readonly actions?: ReactNode
  /**
   * The gate's form, for the card at the end of this position's log.
   *
   * Threaded exactly as `actions` is, and for the same reasons — the page reads `state`,
   * this view only knows where the slot is, and the one slot is offered to both ends
   * because a position is either a step or a run of the composer. It is a second prop
   * rather than a wider `actions` because the two are not the same kind of thing: a press
   * is a node the page can build, where a form needs the questions and only the card that
   * draws them has those.
   */
  readonly answering?: Answering
  /**
   * The plan gate, for the proposal at the end of a compose position's log — threaded as
   * `answering` is, and a third prop for the same reason: the card that draws the plan is
   * the only thing holding what its Approve sends. `undefined` on every step position.
   */
  readonly planning: PlanGate | undefined
  /**
   * Who the gate waits on, for a viewer who may not answer it — handed with `answering` to
   * the card at the end of this position's log, which then draws the gate read-only and
   * ends with it. Threaded as `actions` is, for the same reasons.
   */
  readonly waitingOn?: ReactNode
  /**
   * Why the trak stopped, drawn after everything else because it is the newest thing that
   * happened — the same slot rule the pending `Said` row below follows.
   *
   * Built by the page, for the reason `actions` is: whether it exists is a question about
   * `state` and about who is driving, and the press inside it spends. This view only knows
   * where the slot is. `undefined` at every position but the one the trak stopped at.
   */
  readonly failure?: ReactNode
  /** The library, for each step's mark on a proposal this position returned. */
  readonly agents: readonly AgentDto[]
  /**
   * The branch a hand-off on the plan at the gate would be cut from —
   * `TrakDetailDto.handOffBase`, threaded as `agents` is. Required, `undefined` spelled
   * out: a hop that dropped it would draw a card naming no branch and fail no check.
   */
  readonly handOffBase: HandOffBase
  /**
   * The per-job stop, for a background job's card — built by the page for `actions`'
   * reason, and handed to every section rather than the newest: a job outlives the row
   * it was started on, so the card that needs the press is routinely not the last thing
   * here. `TurnSection` withholds it from every turn that is not live.
   */
  /**
   * The press that ends the check in flight, where the page offers one — the same slot
   * `actions` takes and the same section: a check runs over the newest document alone.
   * Required, `undefined` spelled out, for the row's reason.
   */
  readonly cancelling: Stopping | undefined
  readonly stopJob?: StoppingJob
  /**
   * The note a person left on this step, where its gate is waiting for them — `gateNote`,
   * at the live row alone, for `actions`' reason. Drawn as the newest document's band, in
   * the slot `ApprovedBand` takes once the gate has gone by: the two never stand together,
   * since an approval spends the note. Required, `undefined` spelled out, for the row's
   * reason.
   */
  readonly noted: GateNote | undefined
}): ReactNode => {
  const { turns, at, kind, atGate } = row
  const isStep = kind === "step"
  /**
   * A message that has landed and whose turn has not started yet.
   *
   * **`whyRan` heads a turn with the reason it ran, which means it can only draw a
   * message once the turn it caused exists** — and a turn exists here when the CLI has
   * spawned and written its first transcript line. Between the `POST` landing and that
   * line there is a real gap, and what a person sees in it is their own paragraph
   * disappearing: the bar clears on success, and nothing on the surface has it.
   *
   * So the same question is asked one past the end. `whyRan` places a turn between the
   * ending before it and the ending after it, so asking it for the turn *after* the last
   * one is asking what has been recorded since the last ending — which is exactly the
   * pending cause, and `undefined` the moment the turn shows up and takes it. Nothing is
   * drawn twice and nothing is optimistic: this is the engine already having written it
   * down.
   *
   * Only `Said`. A pending `CheckFailed` has the notice below saying the same thing with
   * its output attached, and a `Restarted` is not addressed to anyone.
   */
  /**
   * What this position sent outside the checkout, once its work was committed.
   *
   * Per position rather than per turn, and it is the one thing in this pane that is:
   * effects run downstream of the gate and the commit, so they belong to the position
   * as a whole rather than to whichever turn happened to file the document they sent.
   * Which is also why it draws below every section rather than inside one.
   */
  const sent = isStep ? effectsAt(log, at) : undefined
  const { filed, sections, outputs, composed, asked, endings, spends, settled, pending, why } =
    perSection(log, row, viewer)
  /**
   * The section a gate's press and an unresolved check belong to: the one holding the
   * newest document.
   *
   * **The last section, for every transcript the engine writes now** — outputs are
   * placed in turn order and a re-ask no longer starts a turn, so the newest is at the
   * end by construction. It differs on a file written before the `Reask` entry existed,
   * where the re-ask's spawn still reads as a turn that filed nothing: there the last
   * section is empty, and a press handed to it is drawn by nothing at all, leaving a
   * gate that cannot be answered from this surface. Following the document rather than
   * the chronology is what those traks need and what this one already does.
   *
   * A run of the composer's newest document is its newest return, drawn by
   * `ComposerOutputView` in that section. Falls back to the last section where nothing was
   * filed.
   */
  const pressAt = newestFiled(isStep ? outputs : composed, asked, sections.length - 1)
  /**
   * The daemon's run, where it is this position's. **Offered to the newest document
   * alone**, because a check in flight is over what a turn has just filed; whether a run
   * that has *ended* belongs to that document is a second question, and `runOf` answers it
   * off the settlement above rather than off the run.
   *
   * **Never a run the agent started.** One carrying a `call` was asked for mid-turn and
   * judged no filing — offered here it would read as the previous attempt's verdict. Its
   * own card in the transcript draws it.
   */
  const live = isStep && check?.step === at && check.call === undefined ? check : undefined
  // What the cards below this log say in the agent's own words, so the log does not say it
  // again as a row. Built from everything drawn below, which is what keeps the two in step.
  const spoken = spokenIn(filed, composed)
  // And the JSON those same cards were filed as, which the log holds as a code block
  // above each one. Read off the log rather than found in the text: the engine reports
  // the slice it took, so what drops out here is exactly what it consumed.
  const envelopes = isStep ? envelopesAt(log, at) : composerEnvelopesIn(log, row.ends)
  // Whether a prose reply is the newest thing this position filed — the case its card has
  // no slot for the gate's answer form, so `footForm` draws one at the foot below.
  // The composer's question gate is the same case: a chat there that was answered in prose
  // leaves the gate on the questions an earlier turn asked.
  const proseNewest = (isStep ? outputs : composed)[pressAt]?.output.type === "message"
  const asking = !proseNewest
    ? undefined
    : isStep
      ? filedAt(log, at).findLast(isQuestions)
      : composed.flatMap((c) => (c === undefined ? [] : [c.output])).findLast(isQuestions)
  // Who approved the newest document, which rides with the presses to its section — or,
  // before anyone has, the note waiting behind Recompose at its gate.
  const approved = bandOf(log, row, viewer, noted)
  // What the newest document's section is handed, and its composer card with it.
  const offered = { actions, answering, waitingOn, atGate, approved, cancelling }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ol className="flex min-w-0 flex-col gap-2">
        {sections.map((section, i) => (
          // A turn carries no id of its own, and its session is not one either — a
          // conversation resumed at a gate runs two turns under the same session. The
          // transcript is append-only, so the position is a real identity.
          // oxlint-disable-next-line react/no-array-index-key -- append-only transcript
          <li key={i} className="flex min-w-0 flex-col gap-2">
            <TurnSection
              turn={section.turn === undefined ? undefined : turns[section.turn]}
              nth={i + 1}
              why={section.cause === undefined ? undefined : why(section.cause)}
              {...{ spoken, envelopes }}
              ending={endings[i]}
              spent={spends[i]}
              // The notice below is the newest thing that happened to this trak, so what it
              // is saying is the last section's ending and never an earlier one — a turn
              // with another after it has been restarted past, which is what moved the
              // state off `Failed`. Where it exists, the line would be its headline again
              // twelve pixels up; where it does not — a failure something is already
              // driving a restart of — the line is the only thing saying what happened.
              noticed={failure !== undefined && i === sections.length - 1}
              worktree={worktree}
              filed={outputs[i]}
              asked={asked[i]}
              // **Each attempt's own, and it is a card's second face rather than a plate
              // above it.** The evidence belongs to the document it disagrees with, so a
              // position re-entered after a failure keeps the failed run on the attempt
              // that earned it and draws the new one on the new document — where the plate
              // this replaces could only ever be about the newest.
              run={runOf(settled[i], i === pressAt ? live : undefined, worktree)}
              // Beside that same document, and a second reason: what a person is being
              // asked about is the newest thing this position filed, and every one above
              // it is an attempt it superseded.
              // **The same section, and all five for the same reason**: the newest document
              // is the one that was taken, and every one above it is an attempt it
              // superseded. `atGate` is offered to both ends exactly as `actions` is, with
              // one difference that is the point of the thing: it is not about where the
              // trak is standing now, so it draws at a position the reader scrolled back
              // to. Handed as one group because one decision places all five — who approved it included.
              {...pressesAt(i === pressAt, offered)}
              // The last section only: every turn above it has ended, and an unanswered
              // call at the end of one of those is a turn that died rather than one still
              // going. `sections` counts what the log knows as well as what the transcript
              // does, so this is the last thing that happened at this position either way.
              live={running && i === sections.length - 1}
              {...{ stopJob, viewer }}
            />
            {composerCard(composed[i], i === pressAt, {
              ...offered,
              planning,
              agents,
              handOffBase,
              opened: openedOn(log, row.at),
            })}
          </li>
        ))}
      </ol>

      {footForm(asking, answering, waitingOn)}

      {/* Last, because it is the newest thing that happened: the card above is what the
          agent said and this is the answer to it. It moves up into the head of the turn
          it caused the moment that turn writes a line. */}
      {pending?._tag === "Said" ? (
        <ol className="flex min-w-0 flex-col gap-2">
          <WhyRan why={pending} viewer={viewer} />
        </ol>
      ) : undefined}

      {/* After the turns and their documents, because that is when it happened: the
          gate was taken, the work was committed, and then this ran. */}
      {sent === undefined ? undefined : <EffectsCard {...sent} />}

      {/* After even that: a message waiting for a turn that will never start is still
          older than the ending the engine wrote. */}
      {failure}
    </div>
  )
}

export default TurnsView
