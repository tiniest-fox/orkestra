/**
 * What was said to and by the trak's composer, for the Compose thread: a person's words on
 * the Compose bar and at the composer's own gates, the composer's replies — a conversation
 * turn's, and a prose answer on its own drive — the plans it proposed while a step ran, and
 * the work it proposed for a new trak.
 *
 * **A reply's words are the log's** — `text` on the event that ended the turn — so a reload
 * draws them; the transcript's last words stand in only on a log written before the field.
 *
 * **In log order — a reply above what its turn filed — after the step it was said beside.** A
 * mid-step plan names its step. Everything else is placed by time, under the newest position
 * that had begun when it was said: the step running then, where the person was looking. The
 * thread draws it on its own background after that step's card, never inside it.
 *
 * **Only the page's own trak talks.** A piece has no composer of its own to talk to.
 */

import type {
  EventDto,
  HandOffProposalDto,
  MidStepPlanDto,
  TrakDetailDto,
  TrakStateDto,
} from "../../../api/types"
import type { Turn } from "../turns/turns"
import { composerAtWork, conversationTurns, splitTurns } from "../turns/turns"
import type { ComposeItem } from "./thread"
import { rowSpan } from "./thread"

export type Talk =
  | {
      readonly _tag: "Asked"
      readonly key: string
      readonly message: string
      readonly by: string | undefined
      /** No conversation turn has read it yet. */
      readonly waiting: boolean
    }
  | {
      readonly _tag: "Replied"
      readonly key: string
      /** What the composer said last; absent while it is still answering, or where it said nothing. */
      readonly text: string | undefined
      readonly live: boolean
      readonly failed: string | undefined
    }
  | {
      readonly _tag: "Plan"
      readonly key: string
      readonly plan: MidStepPlanDto
    }
  | {
      readonly _tag: "HandOff"
      readonly key: string
      readonly handOff: HandOffProposalDto
    }

/** One piece of talk with where it goes: a step's position, or an instant to place by. */
interface Said {
  readonly talk: Talk
  readonly step: number | undefined
  readonly at: number | undefined
  /** The log index it was said at — `undefined` for a reply still being written. */
  readonly index: number | undefined
}

/** One piece of talk under a thread item, with the log index that orders it among what the item filed. */
export interface Placed {
  readonly talk: Talk
  readonly index: number | undefined
}

/** The composer's last words in a turn — its own, not a subagent's. */
const lastWords = (turn: Turn): string | undefined =>
  turn.entries.flatMap((e) => (e._tag === "Text" && e.parent === undefined ? [e.text] : [])).at(-1)

const firstAt = (turn: Turn): number | undefined => turn.entries.find((e) => e.at !== undefined)?.at

/** What a conversation turn said, off its ending where the log carries it. */
const replyText = (log: readonly EventDto[], ended: number, turn: Turn): string | undefined => {
  const e = log[ended]
  return e?._tag === "ComposerConversed" && e.text !== undefined ? e.text : lastWords(turn)
}

/** The words a log event says to or from the composer on its own drive, or `undefined`. */
const driveTalk = (i: number, e: EventDto): Talk | undefined => {
  if (e._tag === "ComposerReturned" && e.output.type === "message")
    return {
      _tag: "Replied",
      key: `said:${String(i)}`,
      text: e.output.text,
      live: false,
      failed: undefined,
    }
  // Who it was said to is the engine's answer — the gate it was pressed at — never what
  // ended next: a stop or a mid-turn replan puts somebody else's ending there.
  if (e._tag === "HumanActed" && e.action._tag === "Chat" && e.toComposer === true)
    return {
      _tag: "Asked",
      key: `chat:${String(i)}`,
      message: e.action.message,
      by: e.by,
      waiting: false,
    }
  // A re-entry a person typed at rest: their words, which the composer is handed. One with
  // a `cause` is the engine's, and one naming an `agent` went to that agent, not the composer.
  if (e._tag === "Reentered" && e.cause === undefined && e.agent === undefined)
    return {
      _tag: "Asked",
      key: `reentered:${String(i)}`,
      message: e.what,
      by: undefined,
      waiting: false,
    }
  return undefined
}

/** The conversation turns' replies, keyed by the log index of the ending that closed each. */
const replies = (
  turns: readonly Turn[],
  log: readonly EventDto[],
  state: TrakStateDto,
): {
  readonly ended: ReadonlyMap<number, Talk>
  readonly live: readonly Said[]
} => {
  const ended = new Map<number, Talk>()
  const live: Said[] = []
  for (const [turn, how] of conversationTurns(turns, log, composerAtWork(state))) {
    if (how.ended === undefined) {
      live.push({
        talk: {
          _tag: "Replied",
          key: `live:${String(turns.indexOf(turn))}`,
          text: lastWords(turn),
          live: true,
          failed: undefined,
        },
        step: undefined,
        at: firstAt(turn),
        index: undefined,
      })
    } else {
      ended.set(how.ended, {
        _tag: "Replied",
        key: `reply:${String(how.ended)}`,
        text: replyText(log, how.ended, turn),
        live: false,
        failed: how.failed,
      })
    }
  }
  return { ended, live }
}

/** The log's talk, in its order, with the replies laid in where each turn ended. */
const said = (trak: TrakDetailDto): readonly Said[] => {
  const turns = splitTurns(trak.transcript, trak.log)
  const { ended, live } = replies(turns, trak.log, trak.state)
  const waiting = new Set((trak.composerMessages ?? []).map((m) => m.id))
  const plans = trak.midStep ?? []
  const handOffs = trak.handOffProposals ?? []
  const out: Said[] = []
  for (const [i, e] of trak.log.entries()) {
    if (e._tag === "ComposerAsked")
      out.push({
        talk: {
          _tag: "Asked",
          key: e.id,
          message: e.message,
          by: e.by,
          waiting: waiting.has(e.id),
        },
        step: undefined,
        at: e.at,
        index: i,
      })
    const spoken = driveTalk(i, e)
    if (spoken !== undefined) out.push({ talk: spoken, step: undefined, at: e.at, index: i })
    const reply = ended.get(i)
    // Above what the turn filed while it ran — a plan or a hand-off lands before the turn
    // ends, and the reply is what introduces it.
    if (reply !== undefined) {
      const after = out.findLastIndex((x) => x.talk._tag === "Asked" || x.talk._tag === "Replied")
      out.splice(after + 1, 0, {
        talk: reply,
        step: undefined,
        at: e.at,
        index: i,
      })
    }
    if (e._tag === "MidStepProposed") {
      const plan = plans.find((p) => p.id === e.id)
      if (plan !== undefined)
        out.push({
          talk: { _tag: "Plan", key: plan.id, plan },
          step: plan.step,
          at: e.at,
          index: i,
        })
    }
    if (e._tag === "HandOffProposed") {
      const handOff = handOffs.find((h) => h.id === e.id)
      if (handOff !== undefined)
        out.push({
          talk: { _tag: "HandOff", key: handOff.id, handOff },
          step: undefined,
          at: e.at,
          index: i,
        })
    }
  }
  return [...out, ...live]
}

/**
 * Which item a piece of talk hangs under: its step's row where it names one, else the
 * newest row that had begun by then — the standing row where it carries no instant, or
 * where no row had begun.
 */
const placeOf = (thread: readonly ComposeItem[], s: Said, standing: number): number => {
  if (s.step !== undefined) {
    const at = thread.findIndex(
      (item) => item.spot.row.kind === "step" && item.spot.row.at === s.step,
    )
    if (at >= 0) return at
  }
  const when = s.at
  if (when !== undefined) {
    const began = thread.findLastIndex((item) => {
      const span = rowSpan(item.spot.row)
      return span !== undefined && span.from <= when
    })
    if (began >= 0) return began
  }
  return standing >= 0 ? standing : thread.length - 1
}

/** The talk under each thread item, by the item's index. */
export const talkByItem = (
  thread: readonly ComposeItem[],
  trak: TrakDetailDto,
  standing: number,
): ReadonlyMap<number, readonly Placed[]> => {
  const by = new Map<number, Placed[]>()
  for (const s of said(trak)) {
    const at = placeOf(thread, s, standing)
    by.set(at, [...(by.get(at) ?? []), { talk: s.talk, index: s.index }])
  }
  return by
}
