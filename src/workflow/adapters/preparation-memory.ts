// Each trak's preparations in this engine's memory, published as they move — see
// `Preparation`. An entry is taken out however its work ends, so an interrupted
// preparation does not stand on a screen after it. Each phase that makes a checkout is
// timed from when it was entered or moved to, and its time handed to the recorder as it
// ends or moves on to another phase. **Every phase is listed in `StageMemory`**, where this
// layer is built over one, whether or not its time is logged.

import { Clock, Effect, Equal, Exit, Layer, Ref } from "effect"
import type { PreparingPhase, StageTime } from "../../vcs/types/preparing.js"
import { Preparation, type StageRecorder } from "../../vcs/ports/preparation.js"
import { beginWith, type EndStage, outcomeOf, StageMemory } from "../../vcs/ports/stage-memory.js"
import { TrakId } from "../domain/trak.js"
import { Feed, Frame } from "../ports/feed.js"

interface Entry {
  readonly key: number
  readonly phase: PreparingPhase
  /** When the entry moved to `phase`, in epoch milliseconds. */
  readonly since: number
  /** Ends the phase in `StageMemory`. A copy's count keeps it, so a copy is one stage. */
  readonly end: EndStage
}

/**
 * Whether a phase's time goes on the log. A copy's runs before every command and setup
 * has its own events, so only the phases that make a checkout are timed.
 */
const TIMED: Readonly<Record<PreparingPhase["_tag"], boolean>> = {
  Checkout: true,
  Creating: true,
  Resuming: true,
  Rebuilding: true,
  Seeding: true,
  Copying: false,
  SettingUp: false,
  SetupBeside: false,
}

/** The newest entry's preparation, which is the one a trak is in. */
const newest = (all: ReadonlyMap<string, readonly Entry[]>, trak: string) =>
  all.get(trak)?.at(-1)?.phase

/** The time `entry` spent at its phase up to `now`, where that phase is timed. */
const endedAt = (entry: Entry, now: number, failed: boolean): StageTime | undefined =>
  TIMED[entry.phase._tag]
    ? { stage: entry.phase._tag, ms: Math.max(0, now - entry.since), ...(failed ? { failed } : {}) }
    : undefined

export const MemoryPreparationLayer = Layer.effect(
  Preparation,
  Effect.gen(function* () {
    const feed = yield* Feed
    const begin = beginWith(yield* Effect.serviceOption(StageMemory))
    const held = yield* Ref.make<ReadonlyMap<string, readonly Entry[]>>(new Map())
    const keys = yield* Ref.make(0)
    const recorder = yield* Ref.make<StageRecorder | undefined>(undefined)

    const stageEnded: StageRecorder = (trak, stage) =>
      Effect.flatMap(Ref.get(recorder), (record) =>
        record === undefined ? Effect.void : record(trak, stage),
      )

    /** Change one trak's entries, and say so where the newest moved. */
    const change = (trak: string, f: (entries: readonly Entry[]) => readonly Entry[]) =>
      Effect.gen(function* () {
        const [before, after] = yield* Ref.modify(held, (all) => {
          const entries = f(all.get(trak) ?? [])
          const next = new Map(all)
          if (entries.length === 0) next.delete(trak)
          else next.set(trak, entries)
          return [[newest(all, trak), newest(next, trak)] as const, next]
        })
        if (Equal.equals(before, after)) return
        yield* feed.publish(Frame.Preparing({ id: TrakId.make(trak), phase: after }))
      })

    /** The entry under `key`, as it stands now. */
    const entryOf = (trak: string, key: number) =>
      Effect.map(Ref.get(held), (all) => all.get(trak)?.find((e) => e.key === key))

    /** The time the entry spent at its phase, handed on where it is timed. */
    const ended = (trak: string, entry: Entry | undefined, failed: boolean) =>
      Effect.gen(function* () {
        if (entry === undefined) return
        const stage = endedAt(entry, yield* Clock.currentTimeMillis, failed)
        if (stage !== undefined) yield* stageEnded(trak, stage)
      })

    /** A move to a phase of another kind ends the one before; a copy's count does not. */
    const moved = (trak: string, key: number, phase: PreparingPhase) =>
      Effect.gen(function* () {
        const entry = yield* entryOf(trak, key)
        const now = yield* Clock.currentTimeMillis
        if (entry === undefined) return
        const another = entry.phase._tag !== phase._tag
        if (another) {
          yield* entry.end("done")
          yield* ended(trak, entry, false)
        }
        const next = another
          ? { key, phase, since: now, end: yield* begin(trak, phase._tag) }
          : { ...entry, phase }
        yield* change(trak, (entries) => entries.map((e) => (e.key === key ? next : e)))
      })

    /** A new entry for `trak` at `phase`, from now. */
    const entered = (trak: string, phase: PreparingPhase) =>
      Effect.gen(function* () {
        const key = yield* Ref.getAndUpdate(keys, (n) => n + 1)
        const since = yield* Clock.currentTimeMillis
        const end = yield* begin(trak, phase._tag)
        yield* change(trak, (entries) => [...entries, { key, phase, since, end }])
        return key
      })

    /** The entry taken out, and its time handed on, however its work ended. */
    const left = (trak: string, key: number, exit: Exit.Exit<unknown, unknown>) =>
      Effect.gen(function* () {
        const entry = yield* entryOf(trak, key)
        if (entry !== undefined) yield* entry.end(outcomeOf(exit))
        yield* change(trak, (entries) => entries.filter((e) => e.key !== key))
        yield* ended(trak, entry, Exit.isFailure(exit))
      })

    return {
      enter: (trak, phase) =>
        Effect.map(
          Effect.acquireRelease(entered(trak, phase), (key, exit) => left(trak, key, exit)),
          (key) => (next: PreparingPhase) => moved(trak, key, next),
        ),
      of: (trak) => Effect.map(Ref.get(held), (all) => newest(all, trak)),
      stageEnded,
      timesTo: (record) => Ref.set(recorder, record),
    }
  }),
)
