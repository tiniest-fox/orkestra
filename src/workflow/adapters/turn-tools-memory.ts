// The turns in flight in this process, held in memory — the only place they can be: a
// turn's scope is a value of the fiber running it, and a restart ends every turn anyway.
// The step and goal composer turns the tools can act for, and every turn the engine holds live —
// a trak's step or composer, or a goal's composer — which `turn_status` reads.
//
// `server` and `reached` are handed in rather than built here, because what a session
// dials is the app's to say — which command, which engine and which credential. Left out,
// `reached` answers that every session runs on this machine.

import { Clock, Deferred, Effect, HashMap, Layer, Option, Ref, type Scope } from "effect"
import type { McpServer } from "../../agent/types/session.js"
import type { ProviderEvent } from "../../agent/types/provider-event.js"
import type { GoalId, TrakId } from "../domain/trak.js"
import {
  type AskingTurn,
  type LiveHeard,
  type LiveOwner,
  type LiveTurn,
  type OpenTurn,
  type ServerAsk,
  TurnTools,
  type TurnToolsShape,
} from "../ports/turn-tools.js"

/**
 * How long a `request_server` call waits for the CLI to report reading its answer before
 * the turn ends anyway — the bound for a provider that reports no `ToolResult` with the
 * call's id.
 */
const ANSWER_HEARD_WAIT = "10 seconds"

/** A turn held open, with its `request_server` ask and the wait that ends the turn. */
interface Held<T> {
  readonly turn: T
  readonly asked: Ref.Ref<ServerAsk | undefined>
  readonly heard: Deferred.Deferred<ServerAsk>
}

/** The open turns of one kind — the steps', or the goal composers' — by whose each is. */
const openTurns = <Id, T extends AskingTurn>() =>
  Effect.map(Ref.make(HashMap.empty<Id, Held<T>>()), (turns) => {
    const held = (id: Id) =>
      Effect.map(Ref.get(turns), (all) => Option.getOrUndefined(HashMap.get(all, id)))
    return {
      open: (id: Id, turn: T) =>
        Effect.gen(function* () {
          const entry: Held<T> = {
            turn,
            asked: yield* Ref.make<ServerAsk | undefined>(undefined),
            heard: yield* Deferred.make<ServerAsk>(),
          }
          yield* Ref.update(turns, HashMap.set(id, entry))
          // Only this turn's own entry: a turn that starts before the last one's scope
          // has finished closing must not be taken off by that close.
          yield* Effect.addFinalizer(() =>
            Ref.update(turns, (all) =>
              Option.getOrUndefined(HashMap.get(all, id)) === entry ? HashMap.remove(all, id) : all,
            ),
          )
          return Deferred.await(entry.heard)
        }),
      ask: (id: Id, ask: ServerAsk) =>
        Effect.gen(function* () {
          const entry = yield* held(id)
          if (entry === undefined) return "noTurn" as const
          const first = yield* Ref.modify(entry.asked, (was) =>
            was === undefined ? [true, ask] : [false, was],
          )
          if (!first) return "again" as const
          // The bound, in the turn's scope: a turn that ends some other way first takes
          // it with it.
          yield* Effect.forkIn(
            Effect.zipRight(Effect.sleep(ANSWER_HEARD_WAIT), Deferred.succeed(entry.heard, ask)),
            entry.turn.scope,
          )
          return "asked" as const
        }),
      /**
       * Release the ask to the turn once the CLI reports reading the call's answer: its
       * `ToolResult` for that call, or the first one after the ask where the call had no id.
       */
      heardAnswer: (id: Id, call: string | undefined) =>
        Effect.gen(function* () {
          const entry = yield* held(id)
          if (entry === undefined) return
          const asked = yield* Ref.get(entry.asked)
          if (asked === undefined || (asked.call !== undefined && asked.call !== call)) return
          yield* Deferred.succeed(entry.heard, asked)
        }),
      current: (id: Id) => Effect.map(held(id), (entry) => entry?.turn),
    }
  })

/** Tells the turn `owner` names that its CLI reported the answer to `call` read. */
type HeardAnswer = (owner: LiveOwner, call: string | undefined) => Effect.Effect<void>

/** One live turn's slot: replaced whole on each event, so a read never sees half an update. */
type Slot = Ref.Ref<LiveTurn>

/** A live turn, opened on the list and taken off it when the caller's scope closes. */
const liveOn =
  (lives: Ref.Ref<readonly Slot[]>, heardAnswer: HeardAnswer) =>
  (owner: LiveOwner): Effect.Effect<LiveHeard, never, Scope.Scope> =>
    Effect.gen(function* () {
      const slot: Slot = yield* Ref.make<LiveTurn>({
        owner,
        startedAt: yield* Clock.currentTimeMillis,
        lastEventAt: undefined,
        pid: undefined,
        execId: undefined,
      })
      yield* Ref.update(lives, (all) => [...all, slot])
      yield* Effect.addFinalizer(() => Ref.update(lives, (all) => all.filter((s) => s !== slot)))
      return (event: ProviderEvent) =>
        event._tag === "ToolResult"
          ? Effect.zipRight(heardAnswer(owner, event.call), touched(slot))
          : event._tag === "Spawned"
            ? Ref.update(slot, (t) => ({ ...t, pid: event.pid, execId: event.execId }))
            : event._tag === "Reask"
              ? Effect.void
              : touched(slot)
    })

/** The slot's provider last said something now. */
const touched = (slot: Slot) =>
  Effect.flatMap(Clock.currentTimeMillis, (at) =>
    Ref.update(slot, (t) => ({ ...t, lastEventAt: at })),
  )

export const MemoryTurnToolsLayer = (
  server: ((id: TrakId) => McpServer) | undefined,
  reached: TurnToolsShape["reached"] = () => Effect.succeed(undefined),
): Layer.Layer<TurnTools> =>
  Layer.effect(
    TurnTools,
    Effect.gen(function* () {
      const steps = yield* openTurns<TrakId, OpenTurn>()
      const composers = yield* openTurns<GoalId, AskingTurn>()
      const lives = yield* Ref.make<readonly Slot[]>([])
      const shape: TurnToolsShape = {
        server,
        reached,
        open: (id, step, requestable) =>
          Effect.flatMap(Effect.scope, (scope) => steps.open(id, { step, scope, requestable })),
        openGoal: (id, requestable) =>
          Effect.flatMap(Effect.scope, (scope) => composers.open(id, { scope, requestable })),
        ask: (asker, ask) =>
          asker.kind === "trak" ? steps.ask(asker.id, ask) : composers.ask(asker.id, ask),
        current: steps.current,
        currentGoal: composers.current,
        live: liveOn(lives, (owner, call) =>
          owner.kind === "trak"
            ? steps.heardAnswer(owner.id, call)
            : composers.heardAnswer(owner.id, call),
        ),
        lives: Effect.flatMap(Ref.get(lives), (all) => Effect.forEach(all, Ref.get)),
      }
      return shape
    }),
  )
