/**
 * The agent's transcript, cut into turns and attributed to the plan entry each one ran
 * for.
 *
 * **Each entry carries the position its turn ran for**, stamped by the runtime from the
 * command it was running — so the attribution is read, not recovered.
 *
 * **Three things cut a turn, and `Spawned` is only one of them.** One `claude` is one
 * turn, so a `Spawned` starts one — but it is written on some paths and not others, which
 * `agent/types/transcript-entry.ts` says outright and is why every entry carries a stamp
 * at all. A transcript where only the composer's turns carry a `Spawned` put every step's
 * lines into the composer turn ahead of them and labelled the lot `"composer"`, which is
 * one row holding the whole file. So a change of stamp cuts as well, and so does a
 * `Session` naming a second id — that last is what separates two turns that ran at the
 * same position under different sessions, which is the ordinary shape after a splice.
 *
 * **A `Reask` is the one thing that stops a `Spawned` cutting.** `elicit` re-prompts a
 * malformed response by resuming the session, which spawns another `claude` — so the
 * rule above would make a re-ask its own turn, while the log records one ending for the
 * whole loop. Where the pane falls back to pairing endings with turns by counting, the
 * mismatch put a position's document on the turn before the one that produced it and left
 * the gate's press on a turn with no document to hang it on. The engine writes the entry;
 * this reads it, rather than inferring a retry from two documents that look alike.
 *
 * **The session join is the fallback, and it is for old transcripts only.** A line
 * written before the engine stamped a position has none, and `AgentReturned` /
 * `TurnFailed` / `ComposerReturned` each carry that turn's `sessionId` *and* its step —
 * which is right for every turn that has **ended**, and that is every turn in every file
 * written before the stamp existed. So nothing already on disk loses its attribution.
 *
 * That join is what could not answer the turn happening *right now*: the agent has
 * spawned and started a session, and the event naming its step is not written until it
 * returns. The stamp answers it, which is why the live turn no longer borrows the
 * position the trak happens to be standing at.
 *
 * A turn with neither is left unplaced rather than guessed at.
 */

import type {
  ComposerOutputDto,
  EventDto,
  PlaceDto,
  StepOutputDto,
  TranscriptEntryDto,
  TrakStateDto,
} from "../../../api/types"

/** One run of the CLI, as the transcript wrote it down. */
export interface Turn {
  /**
   * The CLI session, or `undefined` when the turn died before one existed — a spawn
   * that failed to start writes a `Spawned` entry and never a `Session`.
   */
  readonly session: string | undefined
  /**
   * Where it ran: a plan position, or the composer, which has none. `undefined` when
   * nothing says. The wire's own vocabulary rather than a sentinel — the composer is not
   * a position, and a number pretending it is was only ever wide enough for one of them.
   */
  readonly at: number | "composer" | undefined
  readonly entries: readonly TranscriptEntryDto[]
}

/**
 * Where a turn's CLI ran, off the `Spawned` that opened it — `undefined` for a turn that
 * opened on anything else and for one written before places were recorded. A `Reask`'s
 * second `Spawned` inside the same turn is not asked: the turn is the first spawn's.
 */
export const placeOfTurn = (turn: Turn | undefined): PlaceDto | undefined => {
  const head = turn?.entries[0]
  return head?._tag === "Spawned" ? head.place : undefined
}

/**
 * Which position each session ran at, from the events that carry both.
 *
 * Later wins, deliberately: a session resumed at a `conversation` gate produces a
 * second `AgentReturned` under the same id, and the step is the same both times — but a
 * `TurnFailed` followed by a retry that succeeded should read as the successful one.
 */
const sessionSteps = (log: readonly EventDto[]): ReadonlyMap<string, number | "composer"> => {
  const at = new Map<string, number | "composer">()
  for (const event of log) {
    if (event._tag === "ComposerReturned") at.set(event.sessionId, "composer")
    if (event._tag === "AgentReturned" || event._tag === "OwnerAsked")
      at.set(event.sessionId, event.step)
    if (event._tag === "TurnFailed" && event.sessionId !== undefined && event.step !== undefined)
      at.set(event.sessionId, event.step)
  }
  return at
}

/**
 * The transcript as turns, each one placed.
 *
 * Anything before the first cut — there is normally nothing — becomes a leading turn with
 * no session, so no entry is dropped on the way to being grouped.
 */
export const splitTurns = (
  transcript: readonly TranscriptEntryDto[],
  log: readonly EventDto[],
): readonly Turn[] => {
  const steps = sessionSteps(log)

  const turns: {
    session: string | undefined
    position: number | "composer" | undefined
    entries: TranscriptEntryDto[]
  }[] = []

  // Whether the next `Spawned` is `elicit` asking again rather than a turn beginning.
  // Consumed by that spawn and by nothing else, so a re-ask absorbs exactly one.
  let reasked = false

  for (const entry of transcript) {
    const open = turns.at(-1)
    // A stamp or a session only cuts against one already recorded — the entries before
    // the first of either belong to the turn that is opening, not to a new one.
    const cut =
      open === undefined ||
      (entry._tag === "Spawned" && !reasked) ||
      (entry.position !== undefined &&
        open.position !== undefined &&
        entry.position !== open.position) ||
      (entry._tag === "Session" && open.session !== undefined && entry.id !== open.session)
    if (entry._tag === "Spawned") reasked = false
    if (entry._tag === "Reask") reasked = true
    if (cut) turns.push({ session: undefined, position: undefined, entries: [] })

    const turn = turns.at(-1)
    if (turn === undefined) continue
    turn.entries.push(entry)
    // The first of each answers for the whole turn: every line of one turn carries the
    // same values, which is what the cut above is for.
    turn.position ??= entry.position
    if (entry._tag === "Session") turn.session ??= entry.id
  }

  return turns.map((turn) => {
    // Two sources, both the engine's, neither a guess: what it stamped, and — for a
    // line written before it stamped anything — what the log says that session ran at.
    const at = turn.position ?? (turn.session === undefined ? undefined : steps.get(turn.session))
    return { session: turn.session, at, entries: turn.entries }
  })
}

/**
 * One section of a step's pane: which transcript turn it draws, which ending closed it,
 * and which window its cause is read from — each an index into its own list, so the
 * three lists never have to be the same length.
 */
export interface Section {
  /** Index into the position's turns; absent for a turn that ended before its CLI wrote a line. */
  readonly turn: number | undefined
  /** Index into `turnEndings`; absent for a turn still running or one the log never closed. */
  readonly end: number | undefined
  /** `whyRan`'s turn number; absent on a second turn sharing one window, whose cause is the first's. */
  readonly cause: number | undefined
}

/** The pairing by counting: section `i` is turn `i`, ending `i` and window `i`. */
export const countedSections = (n: number): readonly Section[] =>
  Array.from({ length: n }, (_, i) => ({ turn: i, end: i, cause: i }))

/** When a turn began: its first stamped line, normally the `Spawned` that opened it. */
const startOf = (turn: Turn): number | undefined => turn.entries.find((e) => e.at !== undefined)?.at

/**
 * A position's transcript turns placed against its endings by the engine's stamps.
 *
 * **A turn belongs to the first ending stamped at or after its first line.** The engine
 * stamps the log and the transcript from one clock as it appends, and a turn's lines start
 * after whatever ended the turn before it and before its own ending — so the join holds
 * whichever side is missing an entry. Counting does not: a stop pressed before the CLI
 * wrote `Spawned` is an ending with no transcript turn, and from there every heading,
 * card and press lands one section from its own rows.
 *
 * - An ending no turn began before is a section of its own with no rows — the stop that
 *   killed a turn before it spawned. Its cause is its window's, as any turn's is.
 * - Two turns before one ending — a re-ask written before the engine recorded `Reask`, or
 *   a spawn that raced a stop — share it: the later one is closed by it, the earlier one by
 *   nothing, and only the first is headed by the window's cause.
 * - Turns after the last ending are the one still running, in the window still filling.
 *
 * **Counting where any stamp is missing**, which is every log and transcript written before
 * the engine stamped them: a join over half the entries would place the other half nowhere.
 */
export const stepSections = (
  turns: readonly Turn[],
  log: readonly EventDto[],
  ends: readonly number[],
): readonly Section[] => {
  const endAt = ends.map((i) => log[i]?.at)
  const startAt = turns.map(startOf)
  const counted = () => countedSections(Math.max(turns.length, ends.length))
  if (endAt.includes(undefined) || startAt.includes(undefined)) return counted()

  // Which window each turn began in: the index of the first ending at or after its start.
  const windows = startAt.map((start) => {
    const k = endAt.findIndex((end) => end !== undefined && start !== undefined && end >= start)
    return k === -1 ? ends.length : k
  })
  return Array.from({ length: ends.length + 1 }, (_, k) => k).flatMap((k): Section[] => {
    const mine = turns.flatMap((_, t) => (windows[t] === k ? [t] : []))
    if (mine.length === 0) return k < ends.length ? [{ turn: undefined, end: k, cause: k }] : []
    return mine.map((t, j) => ({
      turn: t,
      end: k < ends.length && j === mine.length - 1 ? k : undefined,
      cause: j === 0 ? k : undefined,
    }))
  })
}

/** The turns that ran for one plan position. Empty is ordinary — a step can be untouched. */
export const stepTurns = (turns: readonly Turn[], at: number): readonly Turn[] =>
  turns.filter((turn) => turn.at === at)

/** How a conversation turn of the composer ended, or that it has not. */
export interface Conversed {
  /** The `ComposerConversed` that ended it, by its place in the log; absent while it runs. */
  readonly ended: number | undefined
  /** Why it did not finish, where it failed. */
  readonly failed: string | undefined
}

/** Whether a turn of the composer's running now would be it composing — the one state
 *  a compose turn runs in, and the composer's own stop. */
export const composerAtWork = (state: TrakStateDto): boolean =>
  state._tag === "Composing" || (state._tag === "Stopping" && state.step === undefined)

/** Whether an event ends a turn of the composer, a conversation's or a compose's. */
const endsComposerTurn = (e: EventDto): boolean =>
  e._tag === "ComposerReturned" ||
  e._tag === "ComposerConversed" ||
  ((e._tag === "TurnFailed" || e._tag === "Restarted") &&
    e.step === undefined &&
    e.sessionId !== undefined)

/**
 * The composer's turns that were conversation turns — a `compose` answered beside a
 * running step — rather than the composer planning.
 *
 * **Told apart by the ending each turn met, in time.** A compose turn stamps its lines
 * with its entry's position and is never one of these. But every composer turn on a trak
 * runs on one session, and a compose turn written before that stamp is `"composer"` like
 * a conversation's, so neither the stamp nor the session separates those. What does is that composer turns never overlap — one permit covers them
 * all — so the first composer ending stamped at or after a turn's last line is that
 * turn's, and only a conversation ends in `ComposerConversed`. A turn with no ending yet is
 * a conversation where the trak is not composing (`composing`), since a compose turn runs
 * only there. A turn whose lines carry no stamp is left a compose turn.
 */
export const conversationTurns = (
  turns: readonly Turn[],
  log: readonly EventDto[],
  composing: boolean,
): ReadonlyMap<Turn, Conversed> => {
  const endings = log.flatMap((e, i) =>
    endsComposerTurn(e) && e.at !== undefined ? [{ e, i, at: e.at }] : [],
  )
  const talks = new Map<Turn, Conversed>()
  for (const turn of turns) {
    if (turn.at !== "composer") continue
    const last = turn.entries.findLast((entry) => entry.at !== undefined)?.at
    if (last === undefined) continue
    const ending = endings.find((end) => end.at >= last)
    if (ending === undefined) {
      if (!composing) talks.set(turn, { ended: undefined, failed: undefined })
    } else if (ending.e._tag === "ComposerConversed") {
      talks.set(turn, { ended: ending.i, failed: ending.e.failed })
    }
  }
  return talks
}

/**
 * The prose a card below the log draws word for word.
 *
 * **A turn's last words are its return value, so the pane held them twice.** A
 * conversational step ends its turn in prose; the runtime wraps that text in a `message`
 * and the pane draws it at the bottom of the position — but the same text is also a `Text`
 * entry in the transcript. Both are `AgentMessage` now, so what was on screen was the same
 * bubble twice over, reading as an agent that said its piece and then said it again.
 *
 * Which is also why this drops the *entry* rather than the output: the copy at the end is
 * the one still on the table, the one a person is answering, and the one a gate's press
 * sits beside.
 *
 * **Matched by text rather than by position, and that is the conservative direction.** The
 * alternative — "drop the last `Text` of a turn" — needs to know which turn produced which
 * output, and that correspondence is not sound: a turn that failed files nothing, an
 * `elicit` retry puts two `Text` entries in one turn, and only the *last* of a composer
 * run's outputs is drawn at all. Getting it wrong there deletes something no card is
 * showing. Here the worst case is a duplicate that survives, which is where this started.
 *
 * Only `message` carries prose. Every other output is an envelope, so its `Text` entry is
 * the JSON — a different string, which `withoutEnvelopes` is what takes out.
 */
export const spokenBelow = (
  outputs: readonly (StepOutputDto | ComposerOutputDto)[],
): ReadonlySet<string> =>
  new Set(outputs.flatMap((o) => (o.type === "message" ? [o.text.trim()] : [])))

/** A turn's entries, without the words a card below is already showing. */
export const withoutSpoken = (
  entries: readonly TranscriptEntryDto[],
  spoken: ReadonlySet<string>,
): readonly TranscriptEntryDto[] =>
  entries.filter((e) => !(e._tag === "Text" && spoken.has(e.text.trim())))

/**
 * A turn's entries without the two rows something else is already saying.
 *
 * A dropped connection arrives twice: Claude writes its error prose as an assistant
 * message, which becomes a `Text` entry drawn as an agent bubble, and then a `result`
 * line saying `is_error`, which becomes `Note{"ApiError(interrupted: …)"}`. The pane says
 * it once, in words — as a line at the foot of the turn, or as the notice below where the
 * trak is still standing at it — so both go.
 *
 * **Matched by text, which is `withoutSpoken`'s conservative direction and for the same
 * reason.** The alternative — drop the last `Text` of the turn that died — deletes a
 * half-written reply that no card is showing. Here the worst case is a duplicate that
 * survives.
 *
 * `error` is the `reason` off *this turn's own* `TurnFailed`, and the scoping is what that
 * buys: a position interrupted, restarted and interrupted again writes the identical
 * string twice, and a string handed to every section folded both — leaving the earlier
 * attempt reading as a turn that stopped for no reason. `filed.ts` pairs each ending with
 * the turn that earned it, so nothing here has to guess which turn a string belongs to.
 *
 * `undefined` is a turn that ended some other way — it filed, it is still running, or the
 * engine died during it, none of which writes these rows. `TurnSection` carries where the
 * pair comes from.
 */
export const withoutFailure = (
  entries: readonly TranscriptEntryDto[],
  error: string | undefined,
): readonly TranscriptEntryDto[] => {
  if (error === undefined) return entries
  const said = error.trim()
  return entries.filter(
    (e) =>
      !(e._tag === "Text" && e.text.trim() === said) &&
      !(e._tag === "Note" && e.text.startsWith("ApiError(") && e.text.includes(said)),
  )
}
