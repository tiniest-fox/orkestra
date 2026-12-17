/**
 * What a position filed, and why it ran again — both read off the log.
 *
 * **Nothing here is a new field on the wire.** `TrakDetailDto.log` already carries every
 * `AgentReturned`, every `ComposerReturned`, every `CheckFailed` and every `HumanActed`,
 * and the drawer already holds the whole thing. The two questions the step pane needs
 * answering — *what did this position produce* and *why did it run a second time* — are
 * projections over that list, so they cost a pure function each and no schema change.
 *
 * The alternative was a `trigger` on the wire. `Trigger` is engine-internal: it selects
 * which resume prompt a turn gets, it is matched exhaustively in `prompt.ts`, and putting
 * it on a DTO would make a client field of something the engine reserves the right to
 * re-shape. The events are the durable record; the trigger is the engine's reading of
 * them, and the client is entitled to its own.
 */

import type {
  AttachmentDto,
  ComposerOutputDto,
  EventDto,
  GitHubSaidDto,
  PlaceDto,
  ServerRequestDto,
  StepOutputDto,
  TrakDetailDto,
} from "../../api/types"

type HumanAction = Extract<EventDto, { _tag: "HumanActed" }>["action"]
type TurnFailed = Extract<EventDto, { readonly _tag: "TurnFailed" }>

/**
 * What a position filed, in log order.
 *
 * A position can file more than once — a check failure re-enters the agent and it returns
 * again — so this is a list rather than a value, and **the last one is the live one**.
 * Everything before it is superseded and a surface that shows them all shows a step
 * arguing with itself.
 *
 * `ComposerReturned` carries no `step`, which is why the composer's outputs are a
 * separate accessor below rather than this function taking `number | "composer"`: one
 * function over two events with different shapes would need a cast at the only point that
 * matters.
 */
export const filedAt = (log: readonly EventDto[], step: number): readonly StepOutputDto[] =>
  log.flatMap((e) => (e._tag === "AgentReturned" && e.step === step ? [e.output] : []))

/** The newest thing a position filed, or `undefined` where it has filed nothing. */
export const lastFiledAt = (log: readonly EventDto[], step: number): StepOutputDto | undefined =>
  filedAt(log, step).at(-1)

/**
 * What a person sent at an answers gate: the positional answers, and the note that
 * belongs to none of them.
 *
 * **One value rather than two maps keyed the same way.** Both are read off the same
 * `HumanActed` in the same window, and a second projection pairing notes to asks would
 * be the same arithmetic written twice — which drifts silently, on exactly the logs it
 * was shaped for, into a note drawn against somebody else's answers.
 */
export interface Answered {
  readonly answers: readonly string[]
  /** Absent where nothing was typed alongside. Never blank — `actFromDto` drops those. */
  readonly note?: string
}

/**
 * What came back to the ask filed at each index of the log, for one kind of ask.
 *
 * **The join is log order, and deliberately not `HumanActed.step`.** An older log holds a
 * nominal `step: 0` at a composer gate, so keying on the position reads the composer's
 * answers as position zero's there. What actually pairs the two is the gate: a reply is
 * submitted at the gate the newest ask opened, so an ask's reply is the one recorded
 * after it and before the next ask — the same windowing `whyRan` does for a cause.
 *
 * **An ask nobody answered is absent, not empty.** Skipped, superseded and replanned-past
 * asks all leave a window with nothing in it, and on screen that is a different card from
 * one answered with a list of nothing. `AnswerQuestionsActionDto` refuses an empty list
 * anyway, so the two can never be confused by a real log — only by this function
 * flattening them.
 */
const repliesByAsk = <R>(
  log: readonly EventDto[],
  asks: "questions" | "permission",
  reply: (action: HumanAction) => R | undefined,
): ReadonlyMap<number, R> => {
  const replies = new Map<number, R>()
  // The newest ask with nothing against it yet. A second ask closes the first unanswered,
  // which is what keeps a composer ask nobody answered from taking the step's answers:
  // a person answers what is on the table, and what is on the table is the last ask.
  let open: number | undefined

  for (const [i, e] of log.entries()) {
    if ((e._tag === "AgentReturned" || e._tag === "ComposerReturned") && e.output.type === asks) {
      open = i
    } else if (e._tag === "HumanActed" && open !== undefined) {
      const r = reply(e.action)
      if (r === undefined) continue
      replies.set(open, r)
      open = undefined
    }
  }

  return replies
}

const answersByAsk = (log: readonly EventDto[]): ReadonlyMap<number, Answered> =>
  repliesByAsk(log, "questions", (action) =>
    action._tag === "AnswerQuestions" ? { answers: action.answers, note: action.note } : undefined,
  )

/** Whether each permission ask was allowed — `true` — or refused. */
const permitsByAsk = (log: readonly EventDto[]): ReadonlyMap<number, boolean> =>
  repliesByAsk(log, "permission", (action) =>
    action._tag === "Permit" ? action.granted : undefined,
  )

/**
 * Where each turn at a position ended, as indices into the log.
 *
 * **Every turn ends at most once, in log order, in the order the turns ran** — so the
 * k-th ending closes the k-th turn the *log* knows about, and that one fact places both a
 * turn's outcome and the next turn's cause. `filedByTurn` and `whyRan` are the same
 * arithmetic asked twice, which is why they read one list rather than counting
 * separately: a position cannot have had one number of turns for its documents and
 * another for its headings.
 *
 * **The k-th ending is not the k-th transcript turn.** A stop pressed before the CLI wrote
 * `Spawned` ends a turn that has no rows, and a turn still running has no ending yet. The
 * pane joins the two lists by the engine's stamps — `stepSections` in `turns.ts` — and
 * everything here is indexed by ending.
 *
 * - `AgentReturned`, or `ComposerReturned` for a run of the composer — it filed. The only
 *   ending with an output. Which of the two is a position's is `mine`'s answer, below.
 * - `OwnerAsked` — it asked the trak's owner for something only they can answer, a server
 *   to connect. It files nothing; `askedByTurn` pairs it with the request.
 * - `TurnFailed` — it launched and died, and the engine said so.
 * - `Restarted` — it launched and the *engine* died, so nothing said so at the time. The
 *   process that writes a `TurnFailed` is the process that was killed, so this is the
 *   turn's only ending, written when somebody picked the trak back up. Two interruptions
 *   at one position is what put a document two turns above the turn that filed it and
 *   left an approval gate with no card to hang its press on.
 * - `Stopped` — a person killed it, and the same thing follows for the same reason: the
 *   process that would have written an ending is the one they killed. It is read exactly
 *   as a restart is, and the two never disagree about a turn — a stop is written in the
 *   drive that replaces the one it interrupted, so nothing else can have closed it.
 * - `FilingAsked` **with a `sessionId`** — a person asked the step for what it has while
 *   a turn was running, and the turn was killed for it. Without one, nothing was killed:
 *   the step was parked in a conversation, its turn already ended by the `AgentReturned`
 *   that parked it, and counting the ask as a second ending would invent a turn. `step`
 *   is on both shapes, so the session is what tells them apart.
 * - `HumanActed` **with a `sessionId`** — a `Replan` pressed while the step's turn ran,
 *   which the route killed to fork the replan in its place. The same test as a filing,
 *   for the same reason: every press at a gate carries the step and no session, and
 *   killed nothing.
 * - `Abandoned` **with a `sessionId`** — the archive found a turn running and killed it.
 *   The step is on it where the turn was a step's, and absent for the composer's, which
 *   is how `mine` tells whose it was; a trak archived while parked carries none of the
 *   three and ends no turn.
 *
 * **`step` on either is the engine saying a turn was in flight.** The record it is
 * stamped from is written inside the turn's bracket and released before *either* of that
 * turn's endings is appended, so a restart following a turn the engine closed has no step
 * to carry and a stepped one names a turn nothing else closed. The shape that lies is a
 * release that did not take — the write is swallowed rather than raised, and a log an
 * older engine left cannot be rewritten — which leaves a stepped restart standing behind
 * a `TurnFailed` for the same turn. Counting that restart as a second ending invents a
 * turn between the two attempts, and puts the second attempt's heading and its document
 * one section below its own rows.
 *
 * So the suppression is keyed on the engine having already written that turn's other
 * ending, and on nothing else. **Never on the client believing no turn could have
 * started**, which it cannot work out: `decide` spawns a turn on five triggers, and the
 * ones a person's answers or a replan start write no per-position event for this function
 * to read — so a rule inferring openness from re-entries drops the ending of every turn
 * those began.
 */
export const turnEndings = (
  log: readonly EventDto[],
  mine: (e: EventDto) => boolean,
): readonly number[] => {
  const ends: number[] = []
  // Whether the newest ending at this position was a `TurnFailed` nothing has passed yet
  // — the one state in which a stepped `Restarted` is re-ending a closed turn.
  let stated = false

  for (const [i, e] of log.entries()) {
    if (
      (e._tag === "AgentReturned" || e._tag === "ComposerReturned" || e._tag === "OwnerAsked") &&
      mine(e)
    ) {
      ends.push(i)
      stated = false
    } else if (e._tag === "TurnFailed" && mine(e)) {
      ends.push(i)
      stated = true
    } else if (
      e._tag === "Restarted" ||
      e._tag === "StopRequested" ||
      e._tag === "Stopped" ||
      ((e._tag === "FilingAsked" ||
        e._tag === "HumanActed" ||
        e._tag === "Abandoned" ||
        e._tag === "SetupFailed" ||
        e._tag === "SeedFailed") &&
        e.sessionId !== undefined)
    ) {
      if (!stated && mine(e)) ends.push(i)
      // Cleared whether or not it counted: the turn either of them began is a new one, and
      // the engine death that ends *it* writes another stepped restart, which is a real
      // ending.
      stated = false
    }
  }

  return ends
}

/**
 * Whether an event ends a turn of *this* position — the one thing that differs between a
 * step's turns and one run of the composer's.
 *
 * A step is keyed by `step`, which every ending that can name a position carries.
 *
 * The composer has no position at all, and every composer turn on a trak resumes one
 * session, so a run's endings are the ones `composeRuns.ts` attributed to its compose
 * entry — `MapRow.ends`, matched by identity. A composer turn that died before a session
 * existed wrote no ending a run can count.
 */
export const atStep =
  (step: number) =>
  (e: EventDto): boolean =>
    "step" in e && e.step === step

export const inRun = (log: readonly EventDto[], ends: readonly number[]) => {
  const mine = new Set(ends.map((i) => log[i]))
  return (e: EventDto): boolean => mine.has(e)
}

/** The returns among a run's endings, in log order, with their indexes. */
const returnsIn = (
  log: readonly EventDto[],
  ends: readonly number[],
): readonly (readonly [number, Extract<EventDto, { readonly _tag: "ComposerReturned" }>])[] =>
  ends.flatMap((i) => {
    const e = log[i]
    return e?._tag === "ComposerReturned" ? [[i, e] as const] : []
  })

/** One thing a position filed, and which of its attempts it was. */
export interface Filed {
  readonly output: StepOutputDto
  /** Which attempt this was, counting from one. */
  readonly nth: number
  /** How many attempts the position has made in total. */
  readonly of: number
  /**
   * What a person sent, where this output was an ask and somebody answered it.
   *
   * `undefined` on every other kind of output, and on an ask that was never answered.
   * It rides on `Filed` rather than being its own projection because the placement is
   * the same arithmetic — a second function pairing answers to turns would be a second
   * copy of it, and the two would drift on exactly the logs this one was shaped for.
   */
  readonly answered?: Answered
  /**
   * Whether a person allowed the command, where this output was a permission ask and
   * somebody answered it. Paired the way `answered` is, for its reason.
   */
  readonly permitted?: boolean
}

/**
 * What each turn at a position filed, in turn order — `undefined` where a turn filed
 * nothing, which is a turn still running or one that died before it could.
 *
 * **A turn's output is the newest thing that turn did, so it belongs to that turn**, and
 * drawing every one of them after every turn would put two of an agent's messages on
 * top of each other with the human's reply and a whole second turn's log above them. On a
 * one-turn position this changes nothing: the document is still the last thing in the pane.
 *
 * **The pairing is counting, and the count is over every way a turn can end** —
 * `turnEndings` above, which is where the endings and the rule about a restart are.
 * Every ending but a return files nothing, and those are what make this sound rather
 * than nearly sound: skipping one shifts every card after it up by one turn.
 *
 * `whyRan` reads the same list to place a *cause*, and a `Restarted` is both — which is
 * why it is read twice and means different things: the end of the turn before it, and the
 * reason for the turn after.
 *
 * **Indexed by ending, not by transcript turn.** The two lists differ wherever a turn ran
 * with no ending — the one still running — or ended with no rows — a stop pressed before
 * its CLI spawned. `stepSections` in `turns.ts` places each transcript turn against these
 * endings by the engine's `at` stamps, and falls back to counting on a log or transcript
 * written before the stamps. A re-ask is folded into its turn off the `Reask` entry, so
 * it is never a turn of its own on either path.
 *
 * A `Restarted` with no `step` ends no turn, and that is the engine's statement rather
 * than this function giving up on one: the stamp comes off the run record at the append,
 * so absent means nothing was in flight — a gate re-parked, a sibling re-driven for
 * nothing, a failure the engine already recorded an ending for. A `TurnFailed` with no
 * step is the one that cannot be attributed, and there the result is a card drawn one
 * turn late, which is the same thing that happens today.
 *
 * Longer than `turns` when the transcript is missing a turn the log knows about, which is
 * every file written before the engine stamped positions. The extra entries are still
 * returned, and the caller still draws them: a pane silently dropping the one thing it
 * exists to show is indistinguishable from a step that filed nothing.
 */
export const filedByTurn = (
  log: readonly EventDto[],
  step: number,
  turns: number,
): readonly (Filed | undefined)[] => {
  const answers = answersByAsk(log)
  const permits = permitsByAsk(log)
  const ended = turnEndings(log, atStep(step)).map((i) => {
    const e = log[i]
    // Every ending that files nothing keeps its slot, which is the whole point of
    // counting endings rather than outputs.
    return e?._tag === "AgentReturned"
      ? { output: e.output, answered: answers.get(i), permitted: permits.get(i) }
      : undefined
  })
  const of = ended.filter((o) => o !== undefined).length
  let nth = 0
  const placed = ended.map((filed) => {
    if (filed === undefined) return undefined
    nth += 1
    return { output: filed.output, answered: filed.answered, permitted: filed.permitted, nth, of }
  })
  return Array.from({ length: Math.max(turns, placed.length) }, (_, i) => placed[i])
}

/**
 * A turn that ended by asking the trak's owner: the request itself, to the owner, or —
 * to anyone else, while the trak is parked on it — only whose answer it waits on.
 */
export type Asked =
  | { readonly _tag: "Request"; readonly request: ServerRequestDto }
  | { readonly _tag: "Owner"; readonly owner: string }

/**
 * What each turn at a position asked its owner, in turn order — `undefined` where a turn
 * ended any other way.
 *
 * **The k-th `OwnerAsked` at a step is the k-th request there**: the engine writes one
 * request per asking turn, and the owner's detail lists a step's requests oldest first.
 * Placed by `turnEndings`, for `filedByTurn`'s reason.
 *
 * **Anyone else's detail carries no requests**, and `owner` — the owner's login, off the
 * access answer — names whose answer it waits on instead.
 * The log's `OwnerAsked` names no server and quotes no reason, so the newest ask, while
 * the position is `parked` on it, is drawn as a wait on the owner and says nothing more.
 * An earlier ask was answered, and a reader with no request to draw it from has no record
 * to show.
 */
export const askedByTurn = (
  log: readonly EventDto[],
  step: number,
  turns: number,
  viewer: Pick<TrakDetailDto, "serverRequests"> & { readonly owner?: string | undefined },
  parked: boolean,
): readonly (Asked | undefined)[] => {
  const mine = (viewer.serverRequests ?? []).filter((r) => r.step === step)
  const ends = turnEndings(log, atStep(step))
  let k = 0
  const ended = ends.map((i, n): Asked | undefined => {
    if (log[i]?._tag !== "OwnerAsked") return undefined
    k += 1
    const request = mine[k - 1]
    if (request !== undefined) return { _tag: "Request", request }
    const { owner } = viewer
    return parked && n === ends.length - 1 && owner !== undefined
      ? { _tag: "Owner", owner }
      : undefined
  })
  return Array.from({ length: Math.max(turns, ended.length) }, (_, i) => ended[i])
}

/**
 * Who approved what a step filed and when — the newest `Approve` at `step`, or `undefined`
 * where nobody pressed one there: a gate the mode took writes none. A composer gate records
 * its compose entry's position, or a nominal 0 on an older log, so this is asked of a
 * step's position only.
 */
export const approvedAt = (
  log: readonly EventDto[],
  step: number,
): { readonly by: string | undefined; readonly at: number | undefined } | undefined => {
  const press = log.findLast(
    (e) => e._tag === "HumanActed" && e.step === step && e.action._tag === "Approve",
  )
  return press?._tag === "HumanActed" ? { by: press.by, at: press.at } : undefined
}

/**
 * What one run of the composer returned.
 *
 * Keyed by the run's endings — `MapRow.ends` — rather than by position or session:
 * `ComposerReturned` carries no `step`, and every composer turn on a trak shares one
 * session. Latest wins within a run — a run that was asked again returns twice.
 *
 * Three of the composer's four outputs are shapes a step can file too, so the pane draws
 * them with the same components. The fourth is the proposal, and that is the one the
 * drawer's Map already draws.
 */
export const composerFiledIn = (
  log: readonly EventDto[],
  ends: readonly number[],
): ComposerOutputDto | undefined => returnsIn(log, ends).at(-1)?.[1].output

/**
 * What a person answered the ask a compose run ended on, or `undefined` where the run
 * ended on something else or nobody answered.
 *
 * Keyed by the run's endings for the reason `composerFiledIn` is, and asked of the *last*
 * output in the run for the same reason: a run that asked and then, resumed, proposed has one
 * card on screen and it is the proposal's. Latest wins, and a proposal has no answers.
 */
export const composerAnswersIn = (
  log: readonly EventDto[],
  ends: readonly number[],
): Answered | undefined => {
  const last = returnsIn(log, ends).at(-1)
  return last === undefined ? undefined : answersByAsk(log).get(last[0])
}

/** What one turn of a run of the composer returned, and what a person answered it. */
export interface ComposerFiled {
  readonly output: ComposerOutputDto
  readonly answered: Answered | undefined
}

/**
 * What each turn of one run of the composer returned, by the run's endings — `undefined`
 * for an ending that returned nothing, a failure or a stop. The composer's `filedByTurn`:
 * one card per turn, so a question it asked and the answers it was given stay on screen
 * once the turn they resumed proposes.
 */
export const composerFiledByTurn = (
  log: readonly EventDto[],
  ends: readonly number[],
): readonly (ComposerFiled | undefined)[] => {
  const answers = answersByAsk(log)
  return ends.map((i) => {
    const e = log[i]
    return e?._tag === "ComposerReturned"
      ? { output: e.output, answered: answers.get(i) }
      : undefined
  })
}

/**
 * The text each turn at a position wrote its output as, for the log above to subtract.
 *
 * Every turn's, not the newest — a position that filed twice has two entries on screen
 * and both hold JSON. Turns that reported none contribute nothing, which is what leaves
 * a prose answer and a malformed envelope drawn whole.
 *
 * A set rather than a list: `withoutEnvelopes` asks which of them an entry holds, and
 * the same string filed twice is one answer.
 */
export const envelopesAt = (log: readonly EventDto[], step: number): ReadonlySet<string> =>
  new Set(
    log.flatMap((e) =>
      e._tag === "AgentReturned" && e.step === step && e.envelope !== undefined ? [e.envelope] : [],
    ),
  )

/**
 * The same, for a run of the composer — keyed by the run's endings, because
 * `ComposerReturned` carries no position. See `composerFiledIn`.
 */
export const composerEnvelopesIn = (
  log: readonly EventDto[],
  ends: readonly number[],
): ReadonlySet<string> =>
  new Set(returnsIn(log, ends).flatMap(([, e]) => (e.envelope === undefined ? [] : [e.envelope])))

/**
 * Why a turn ran, when something caused it.
 *
 * Absent on a position's **first** turn, and that is the point: a mark saying *first
 * attempt* announces something ordinary, where a reader's real question at a second turn
 * is why there was one. So this answers only for turns after the first.
 *
 * The four causes are the four events that can sit between two turns at one position:
 *
 * - `CheckFailed` — a declared check came back non-zero, and the agent was re-entered
 * - `HumanActed` with a `Chat` — a person typed something, and it resumed the session
 * - `Restarted` — a turn was cut off and somebody picked it back up
 * - `FilingAsked` — a person asked the step for what it has, and it was re-entered to file
 * - `ModelSwitched` — the step's CLI could not run, and a person moved it to another model.
 *   The cause rides along off the `TurnFailed` that opened the window.
 *
 * `Approve` and `Skip` are deliberately not causes: both move the trak *past* this
 * position, so a turn cannot follow them here.
 *
 * **`Stopped` is not one either, and it is the interesting absence.** It ends a turn, so
 * it opens the window below — but nothing runs at that position again until the person
 * who stopped it says something, and that `Chat` is later in the same window and wins.
 * Naming the stop as well would head the resumed turn with *a turn was cut off* over the
 * sentence that actually caused it.
 */
export type Why =
  | { readonly _tag: "CheckFailed"; readonly name: string }
  | {
      readonly _tag: "Said"
      readonly text: string
      readonly attachments: readonly AttachmentDto[]
      /** Who wrote it — the press's `by`, or its first voice's. Absent names the owner. */
      readonly by?: string | undefined
      /** A goal's composer wrote it, which no person did. */
      readonly composer?: true | undefined
      /**
       * Each voice's own part, where the engine sent several people's messages as one
       * chat — drawn as one bubble each, so each wears its writer's face. Absent for one.
       */
      readonly parts?: Extract<HumanAction, { _tag: "Chat" }>["voices"]
    }
  | { readonly _tag: "Restarted" }
  | { readonly _tag: "Filing" }
  | {
      readonly _tag: "Switched"
      readonly from: string
      readonly to: string
      /** Why the CLI could not run, off the failed turn. Absent where it said nothing. */
      readonly cannotRun: TurnFailed["cannotRun"]
    }

/**
 * The cause of the `n`th turn at a position, counting from zero.
 *
 * The window is the one `turnEndings` draws: turn `n`'s cause is whatever was recorded
 * after turn `n - 1` ended and before turn `n` did, and the newest such thing wins. What
 * sits between them and means nothing here — `WorkCommitted`, another position's turn, a
 * spawn's children landing — is passed over, which is the point of naming the causes
 * rather than taking the last event before the turn.
 *
 * **Bounded by whatever *ended* the previous turn, not by `AgentReturned` alone.** A turn
 * the provider cut off ends in a `TurnFailed`, so counting returns left every cause after
 * one of those in a window that never opened — and the restart this trak's failure notice
 * offers is always in that position. It headed the second attempt with nothing at all, on
 * every log an interruption writes.
 *
 * Asked one past the last turn as well, for a cause the turn it will head has not started
 * for yet: `to` falls to the end of the log, which is the window still filling up.
 * `undefined` past that — a transcript holding turns the log has no endings for has no
 * window to read.
 */
export const whyRan = (log: readonly EventDto[], step: number, turn: number): Why | undefined =>
  causeIn(log, turnEndings(log, atStep(step)), atStep(step), turn, log.length)

/**
 * The same, for one run of the composer — its windows drawn by the run's endings
 * (`MapRow.ends`), as every other question about a run is.
 *
 * **Every press in a run's window is at one of its own gates**: between two of a run's
 * endings the trak stands at the composer's plan, answers or conversation gate and nowhere
 * else. So a chat there is this run's whatever `step` it carries, which is what draws a log
 * that recorded a nominal `step: 0` at those gates the same as one recording the entry.
 *
 * **The window after the last ending is cut where the trak moves on** — the first approval,
 * or the first ending of any other turn — because past that point the presses belong to the
 * steps the plan entered, and a step's chat would otherwise be drawn as this run's pending line.
 */
export const composerWhyIn = (
  log: readonly EventDto[],
  ends: readonly number[],
  turn: number,
): Why | undefined => {
  const last = ends.at(-1)
  const moved =
    last === undefined
      ? -1
      : log.findIndex(
          (e, i) =>
            i > last &&
            ((e._tag === "HumanActed" && e.action._tag === "Approve") ||
              e._tag === "AgentReturned" ||
              e._tag === "ComposerReturned" ||
              e._tag === "ComposerConversed"),
        )
  return causeIn(log, ends, () => true, turn, moved < 0 ? log.length : moved)
}

/**
 * Turn `n`'s cause, read from the window between `ends[n - 1]` and `ends[n]` — or `open`,
 * where the window is the one still filling. `here` says which step-stamped events in it
 * are this position's.
 */
const causeIn = (
  log: readonly EventDto[],
  ends: readonly number[],
  here: (e: EventDto) => boolean,
  turn: number,
  open: number,
): Why | undefined => {
  if (turn <= 0) return undefined

  const from = ends[turn - 1]
  if (from === undefined) return undefined
  const to = ends[turn] ?? open

  let pending: Why | undefined
  let cannotRun: TurnFailed["cannotRun"]
  // From the boundary itself rather than past it. A `Restarted` is the only ending that is
  // also a cause — it closes the turn it interrupted and is the reason for the one after —
  // so the window that skipped it drew the restart nowhere. The ending that *shuts* this
  // window is excluded for the mirror of that reason: where it is a `Restarted`, it belongs
  // to the next turn's heading.
  for (const e of log.slice(from, to)) {
    if (e._tag === "CheckFailed" && here(e)) pending = { _tag: "CheckFailed", name: e.name }
    if (e._tag === "Restarted") pending = { _tag: "Restarted" }
    if (e._tag === "TurnFailed" && here(e)) cannotRun = e.cannotRun
    if (e._tag === "ModelSwitched" && here(e))
      pending = { _tag: "Switched", from: e.from, to: e.model, cannotRun }
    // Both shapes: a turn killed for it is an ending and a cause, as a restart is; a
    // parked conversation asked to file is a cause alone.
    if (e._tag === "FilingAsked" && here(e)) pending = { _tag: "Filing" }
    if (e._tag === "HumanActed" && here(e) && e.action._tag === "Chat") {
      const voices = e.action.voices ?? []
      const first = voices[0]
      pending = {
        _tag: "Said",
        text: e.action.message,
        attachments: e.action.attachments ?? [],
        by: first === undefined ? e.by : first.by,
        composer: first?.composer,
        parts: voices.length > 1 ? voices : undefined,
      }
    }
  }

  return pending
}

/**
 * How a turn ended, where the engine wrote a `TurnFailed` for it.
 *
 * Two fields because a stopped turn is two facts — `reason` is what the provider said and
 * `apiKind` is what it called it — and `format/failure.ts` turns the pair into the words
 * the notice already uses. `apiKind` is `undefined` wherever nothing was classified, which
 * is every non-zero exit and every log written before the field existed; it is *nobody
 * said* and never `unclassified`.
 */
export interface Ending {
  readonly reason: string
  readonly apiKind: Extract<EventDto, { readonly _tag: "TurnFailed" }>["apiKind"]
  /** Why the turn's CLI could not run, where that is what ended it. */
  readonly cannotRun?: TurnFailed["cannotRun"]
  /** The runner verb under the turn's spawn, where one failed — a sandbox that would not start. */
  readonly runner?: Extract<EventDto, { readonly _tag: "TurnFailed" }>["runner"]
}

/**
 * How each turn at a position ended, in turn order — `undefined` for a turn that filed,
 * one still running, and one the *engine* died during, none of which has anything to say.
 *
 * **The question the trak's state cannot answer.** A `Failed` state names the newest
 * ending and nothing else, so a restart takes the only account of an interruption off the
 * screen with it: the notice goes, the two rows the provider wrote come back raw, and a
 * turn that was cut off reads as one that stopped for no reason. This is the same list
 * `filedByTurn` and `whyRan` read, asked a third time — indexed by ending, as they are — so
 * the answer is per turn rather than per trak and survives everything after it.
 *
 * Padded to `turns` for the reason `filedByTurn` is, and longer than it where the log
 * knows about a turn the transcript does not.
 */
const endedByTurn = (
  log: readonly EventDto[],
  mine: (e: EventDto) => boolean,
  turns: number,
): readonly (Ending | undefined)[] => {
  const ended = turnEndings(log, mine).map((i) => {
    const e = log[i]
    if (e?._tag !== "TurnFailed") return undefined
    const ending: Ending = { reason: e.reason, apiKind: e.apiKind }
    if (e.cannotRun !== undefined) Object.assign(ending, { cannotRun: e.cannotRun })
    return e.runner === undefined ? ending : Object.assign(ending, { runner: e.runner })
  })
  return Array.from({ length: Math.max(turns, ended.length) }, (_, i) => ended[i])
}

export const endedAt = (
  log: readonly EventDto[],
  step: number,
  turns: number,
): readonly (Ending | undefined)[] => endedByTurn(log, atStep(step), turns)

/**
 * The same, for one run of the composer — keyed by the run's endings, because
 * `ComposerReturned` carries no position. See `composerFiledIn`, and `inRun`.
 */
export const composerEndedIn = (
  log: readonly EventDto[],
  ends: readonly number[],
  turns: number,
): readonly (Ending | undefined)[] => endedByTurn(log, inRun(log, ends), turns)

/**
 * The check that came back non-zero over one turn's document, with what it printed.
 *
 * The `checks` gate is the one place a reader cannot judge without the evidence — you are
 * being asked to accept work its own check disagrees with — and `CheckFailed` carries
 * every half of it. `command` and `exitCode` are optional on the event and stay optional
 * here: a log written before they existed has neither, and a timeout has no exit code to
 * report.
 */
export interface FailedCheck {
  readonly name: string
  readonly output: string
  /** How many times this check has come back non-zero at this position, counting this one. */
  readonly attempts: number
  /** The line as spawned, absolute path and all. Shortening it for display is the surface's. */
  readonly command?: string
  readonly exitCode?: number
  /** Where the run happened, off the event. Absent on a log written before it was recorded. */
  readonly place?: PlaceDto
}

/** One effect this position ran, and what it printed. */
export interface RanEffect {
  readonly name: string
  readonly output: string
  /** It exited non-zero, which is what stopped the trak. */
  readonly failed: boolean
  /** GitHub's lines in what it printed, where it failed talking to GitHub. */
  readonly github?: GitHubSaidDto
}

/**
 * What this position's effects did, and when they did it.
 *
 * **The only record that anything happened outside this checkout.** An effect acts —
 * it opens a pull request, it posts somewhere — and nothing here can look again to
 * find out, so the bytes it printed are the whole of what a reader gets, and a link
 * among them exists nowhere else on the surface.
 *
 * **`at` is not decoration.** What is drawn is what a script saw at the moment it
 * ran; nothing polls and nothing re-asks, so a card without the time on it would be
 * making a claim about now that the client has no way to stand behind.
 *
 * The newest run wins whole. A restart re-issues the effects, and what the run before
 * it printed is a description of a world that has moved — where a check's superseded
 * output is merely an attempt the agent replaced.
 *
 * `undefined` where nothing ran, **including where the engine wrote `ran: []`**: every
 * step boundary passes through `Effecting` and almost none declares an effect, so a
 * card saying *nothing acted* would be on nearly every position in the app. A skip is the
 * exception: nothing ran there either, and the card is the note that says which effects.
 */
export const effectsAt = (
  log: readonly EventDto[],
  step: number,
):
  | {
      readonly effects: readonly RanEffect[]
      /** What a person's skip kept from running, where one did — the note on the step. */
      readonly skipped?: readonly string[]
      readonly at: number | undefined
    }
  | undefined => {
  const last = log.findLast(
    (e) => (e._tag === "EffectsRan" || e._tag === "EffectFailed") && e.step === step,
  )
  // `findLast` does not narrow the union, so each tag is re-checked rather than asserted.
  if (last?._tag === "EffectFailed") {
    const github = last.github === undefined ? {} : { github: last.github }
    return {
      effects: [{ name: last.name, output: last.output, failed: true, ...github }],
      at: last.at,
    }
  }
  if (last?._tag === "EffectsRan" && last.skipped !== undefined) {
    return { effects: [], skipped: last.skipped, at: last.at }
  }
  if (last?._tag !== "EffectsRan" || last.ran.length === 0) return undefined
  return {
    effects: last.ran.map((r) => ({ name: r.name, output: r.output, failed: false })),
    at: last.at,
  }
}

/**
 * How the check over one turn's document came out, where it ran at all.
 *
 * **Both outcomes, not just the failure**, and that is the whole point of the type: the
 * daemon holds one run in memory with no turn on it, and *which document did this judge*
 * has exactly one answer on the log — the turn whose window holds the settlement matching
 * it. A shape that named only failures could answer that question for a failed run and
 * had to guess for a passed one, which is how a green verdict landed over work no check
 * had run on. `check.ts` does the matching.
 *
 * `Passed` carries nothing because there is nothing to carry: `ChecksPassed{step, ran}`
 * has no output, no duration and no exit code, so everything a passed run can show comes
 * from the daemon's memory of it or from nowhere.
 *
 * **`Skipped` is the same event with `skipped` on it** — a person's switch kept the named
 * checks from running, and the step was accepted as a pass accepts it. Its own tag rather
 * than a field on `Passed`, because the card has to say so twice and a pass that reads as
 * one is exactly how a step nobody checked comes to look like a step that passed.
 * `Cancelled` is a person ending the run: no verdict, no strike, and the name of the check
 * where the engine had it.
 *
 * **`Reused` is a pass where nothing ran**: every check was accepted on an earlier pass
 * over exactly these files. Its own tag for `Skipped`'s reason — the daemon holds no run
 * for it, so a `Passed` here would pair with whatever older run it still remembers and
 * draw that run's console over a document it never judged. A pass where some checks ran
 * and others were reused is `Passed`: the run the daemon holds is this one.
 */
export type Settled =
  | { readonly _tag: "Passed" }
  | { readonly _tag: "Skipped"; readonly names: readonly string[] }
  | { readonly _tag: "Reused"; readonly names: readonly string[] }
  | { readonly _tag: "Failed"; readonly failed: FailedCheck }
  | { readonly _tag: "Cancelled"; readonly name: string | undefined }

/**
 * How each turn's check came out, in turn order — `undefined` for a turn no check ran
 * over, one still waiting for its check, and one that filed nothing.
 *
 * **Per turn, because a verdict belongs to the document it is about.** A position that
 * failed a check and was re-entered files twice, and the failure is about the first of
 * them: it is the reason the second exists. The pairing is the window arithmetic `whyRan`
 * and `filedByTurn` already use — turn `n`'s settlement is whatever was recorded after
 * turn `n` ended and before turn `n + 1` did — asked a fourth time, so nothing here can
 * disagree with them about how many turns a position had.
 *
 * **The newest settlement in a window wins.** One pass of `RunChecks` writes one event —
 * it returns at the first check that comes back non-zero, or with one `ChecksPassed`
 * naming all of them — but a window can hold more than one pass: a check refused before
 * it ran settles as a failure, and a Retry runs the checks again with no turn between.
 * The newer verdict is what the document stands on now, and every failure in the window
 * still counts toward its check's attempts.
 *
 * **A settlement before the first ending belongs to no turn and is dropped.** It cannot
 * happen against a real log — a check runs on what a turn filed, so an `AgentReturned` is
 * always in front of it — and attributing it to turn zero would put an earlier position's
 * verdict on this one's first document.
 *
 * A failure is deliberately not withdrawn when a later run passes. It is a fact about the
 * attempt that earned it, and the attempt keeps it: what stops a resolved failure reading
 * as the reason you are being asked now is that the card carrying it is a superseded one,
 * folded under `Attempt 1 of 2`.
 */
export const settledByTurn = (
  log: readonly EventDto[],
  step: number,
  turns: number,
): readonly (Settled | undefined)[] => {
  const ends = turnEndings(log, atStep(step))
  const attempts = new Map<string, number>()
  const settled = ends.map((from, turn) => {
    const to = ends[turn + 1] ?? log.length
    const window = log
      .slice(from + 1, to)
      .filter(
        (e) =>
          (e._tag === "CheckFailed" || e._tag === "ChecksPassed" || e._tag === "ChecksCancelled") &&
          e.step === step,
      )
    for (const e of window) {
      if (e._tag === "CheckFailed") attempts.set(e.name, (attempts.get(e.name) ?? 0) + 1)
    }
    const event = window.at(-1)
    if (event === undefined) return undefined
    if (event._tag === "ChecksPassed") {
      if (event.skipped !== undefined) return { _tag: "Skipped" as const, names: event.skipped }
      return event.ran.length === 0 && event.reused !== undefined
        ? { _tag: "Reused" as const, names: event.reused }
        : { _tag: "Passed" as const }
    }
    if (event._tag === "ChecksCancelled") return { _tag: "Cancelled" as const, name: event.name }
    if (event._tag !== "CheckFailed") return undefined
    return {
      _tag: "Failed" as const,
      failed: {
        name: event.name,
        output: event.output,
        attempts: attempts.get(event.name) ?? 1,
        command: event.command,
        exitCode: event.exitCode,
        place: event.place,
      },
    }
  })
  return Array.from({ length: Math.max(turns, settled.length) }, (_, i) => settled[i])
}
