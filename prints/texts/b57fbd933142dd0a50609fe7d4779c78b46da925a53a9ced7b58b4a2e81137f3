// The turns in flight in this process, held in memory — the only place they can be: a
// turn's scope is a value of the fiber running it, and a restart ends every turn anyway.
// Two lists: the step turns the tools can act for, and every turn the engine holds live —
// a trak's step or composer, or a goal's composer — which `turn_status` reads.
//
// `server` and `reached` are handed in rather than built here, because what a session
// dials is the app's to say — which command, which engine and which credential. Left out,
// `reached` answers that every session runs on this machine.

import { Clock, Deferred, Effect, HashMap, Layer, Ref, type Scope } from "effect"
import type { McpServer } from "../../agent/types/session.js"
import type { ProviderEvent } from "../../agent/types/provider-event.js"
import type { TrakId } from "../domain/trak.js"
import {
  type LiveHeard,
  type LiveOwner,
  type LiveTurn,
  type OpenTurn,
  type ReachedTools,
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

/** A step turn held open, with its `request_server` ask and the wait that ends the turn. */
type Asked = { readonly ask: ServerAsk; readonly call: string | undefined } | undefined

interface Held {
  readonly turn: OpenTurn
  readonly asked: Ref.Ref<Asked>
  readonly heard: Deferred.Deferred<ServerAsk>
}

type Turns = Ref.Ref<HashMap.HashMap<TrakId, Held>>

/**
 * The ask a step turn made, released to the turn once the CLI reports reading the call's
 * answer: its `ToolResult` for that call, or the first one after the ask where the call
 * had no id.
 */
const heardAnswer = (turns: Turns, id: TrakId, call: string | undefined) =>
  Effect.gen(function* () {
    const held = HashMap.get(yield* Ref.get(turns), id)
    if (held._tag === "None") return
    const asked = yield* Ref.get(held.value.asked)
    if (asked === undefined || (asked.call !== undefined && asked.call !== call)) return
    yield* Deferred.succeed(held.value.heard, asked.ask)
  })

/** One live turn's slot: replaced whole on each event, so a read never sees half an update. */
type Slot = Ref.Ref<LiveTurn>

/** A live turn, opened on the list and taken off it when the caller's scope closes. */
const liveOn =
  (lives: Ref.Ref<readonly Slot[]>, turns: Turns) =>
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
        event._tag === "ToolResult" && owner.kind === "trak"
          ? Effect.zipRight(heardAnswer(turns, owner.id, event.call), touched(slot))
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
  reached: (id: TrakId) => Effect.Effect<ReachedTools | undefined> = () =>
    Effect.succeed(undefined),
): Layer.Layer<TurnTools> =>
  Layer.effect(
    TurnTools,
    Effect.gen(function* () {
      const turns: Turns = yield* Ref.make(HashMap.empty<TrakId, Held>())
      const lives = yield* Ref.make<readonly Slot[]>([])
      const shape: TurnToolsShape = {
        server,
        reached,
        open: (id, step, requestable) =>
          Effect.gen(function* () {
            const turn: OpenTurn = { step, scope: yield* Effect.scope, requestable }
            const entry: Held = {
              turn,
              asked: yield* Ref.make<Asked>(undefined),
              heard: yield* Deferred.make<ServerAsk>(),
            }
            yield* Ref.update(turns, HashMap.set(id, entry))
            // Only this turn's own entry: a turn that starts before the last one's scope
            // has finished closing must not be taken off by that close.
            yield* Effect.addFinalizer(() =>
              Ref.update(turns, (held) => {
                const now = HashMap.get(held, id)
                return now._tag === "Some" && now.value.turn === turn
                  ? HashMap.remove(held, id)
                  : held
              }),
            )
            return Deferred.await(entry.heard)
          }),
        ask: (id, ask, call) =>
          Effect.gen(function* () {
            const held = HashMap.get(yield* Ref.get(turns), id)
            if (held._tag === "None") return "noTurn" as const
            const first = yield* Ref.modify(held.value.asked, (was) =>
              was === undefined ? [true, { ask, call }] : [false, was],
            )
            if (!first) return "again" as const
            // The bound, in the turn's scope: a turn that ends some other way first takes
            // it with it.
            yield* Effect.forkIn(
              Effect.zipRight(
                Effect.sleep(ANSWER_HEARD_WAIT),
                Deferred.succeed(held.value.heard, ask),
              ),
              held.value.turn.scope,
            )
            return "asked" as const
          }),
        current: (id) =>
          Effect.map(Ref.get(turns), (held) => {
            const turn = HashMap.get(held, id)
            return turn._tag === "Some" ? turn.value.turn : undefined
          }),
        live: liveOn(lives, turns),
        lives: Effect.flatMap(Ref.get(lives), (all) => Effect.forEach(all, Ref.get)),
      }
      return shape
    }),
  )
