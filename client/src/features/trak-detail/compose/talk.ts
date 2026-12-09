/**
 * What was said to and by the trak's composer beside its steps, for the Compose thread:
 * a person's words on the Compose bar, the composer's replies, the plans it proposed while
 * a step ran, and the work it proposed for a new trak.
 *
 * **In log order — a reply above what its turn filed — under the step it was said beside.** A
 * mid-step plan names its step. Everything else is placed by time, under the newest position
 * that had begun when it was said: the step running then, where the person was looking.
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
  | { readonly _tag: "Plan"; readonly key: string; readonly plan: MidStepPlanDto }
  | { readonly _tag: "HandOff"; readonly key: string; readonly handOff: HandOffProposalDto }

/** One piece of talk with where it goes: a step's position, or an instant to place by. */
interface Said {
  readonly talk: Talk
  readonly step: number | undefined
  readonly at: number | undefined
}

/** The composer's last words in a turn — its own, not a subagent's. */
const lastWords = (turn: Turn): string | undefined =>
  turn.entries.flatMap((e) => (e._tag === "Text" && e.parent === undefined ? [e.text] : [])).at(-1)

const firstAt = (turn: Turn): number | undefined => turn.entries.find((e) => e.at !== undefined)?.at

/** The conversation turns' replies, keyed by the log index of the ending that closed each. */
const replies = (
  turns: readonly Turn[],
  log: readonly EventDto[],
  state: TrakStateDto,
): { readonly ended: ReadonlyMap<number, Talk>; readonly live: readonly Said[] } => {
  const ended = new Map<number, Talk>()
  const live: Said[] = []
  for (const [turn, how] of conversationTurns(turns, log, composerAtWork(state))) {
    const text = lastWords(turn)
    if (how.ended === undefined) {
      live.push({
        talk: {
          _tag: "Replied",
          key: `live:${String(turns.indexOf(turn))}`,
          text,
          live: true,
          failed: undefined,
        },
        step: undefined,
        at: firstAt(turn),
      })
    } else {
      ended.set(how.ended, {
        _tag: "Replied",
        key: `reply:${String(how.ended)}`,
        text,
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
      })
    const reply = ended.get(i)
    // Above what the turn filed while it ran — a plan or a hand-off lands before the turn
    // ends, and the reply is what introduces it.
    if (reply !== undefined) {
      const after = out.findLastIndex((x) => x.talk._tag === "Asked" || x.talk._tag === "Replied")
      out.splice(after + 1, 0, { talk: reply, step: undefined, at: e.at })
    }
    if (e._tag === "MidStepProposed") {
      const plan = plans.find((p) => p.id === e.id)
      if (plan !== undefined)
        out.push({ talk: { _tag: "Plan", key: plan.id, plan }, step: plan.step, at: e.at })
    }
    if (e._tag === "HandOffProposed") {
      const handOff = handOffs.find((h) => h.id === e.id)
      if (handOff !== undefined)
        out.push({ talk: { _tag: "HandOff", key: handOff.id, handOff }, step: undefined, at: e.at })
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
): ReadonlyMap<number, readonly Talk[]> => {
  const by = new Map<number, Talk[]>()
  for (const s of said(trak)) {
    const at = placeOf(thread, s, standing)
    by.set(at, [...(by.get(at) ?? []), s.talk])
  }
  return by
}
