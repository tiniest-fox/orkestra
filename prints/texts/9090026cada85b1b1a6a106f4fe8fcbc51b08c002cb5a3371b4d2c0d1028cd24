// A trak composer's conversation turns, as the daemon runs them: a driver per trak, and the
// turn each one runs beside whatever the trak is doing. The Compose bar's press and the
// composer's own tool calls are in `routes/actions.ts` and `composer-tools.ts`.
//
// **Its own file so a flow test can build it without the routes**, for `goal-drives.ts`'s
// reason.

import { randomUUID } from "node:crypto"
import { Context, Effect, Exit, Fiber, Layer, Ref, Scope } from "effect"
import * as ServerResponse from "@effect/platform/HttpServerResponse"
import type { CreatedDto } from "@orkestra/shared/dto/actions"
import type { SessionId, SteeredMessage } from "../agent/types/session.js"
import { Provider } from "../agent/ports/provider.js"
import { Prompts } from "../prompts/ports/prompts.js"
import type { Attachment } from "../workflow/domain/attachment.js"
import { type Event, Events } from "../workflow/domain/event.js"
import { conversationOwed } from "../workflow/domain/owed.js"
import { replayHistory } from "../workflow/domain/replay.js"
import { owesConversation, type TrakId, type UserId } from "../workflow/domain/trak.js"
import { Ids } from "../workflow/ports/ids.js"
import { Locks } from "../workflow/ports/locks.js"
import { afterBootHold } from "../workflow/ports/boot-hold.js"
import { withProjectFiles } from "../workflow/ports/project-files.js"
import { StartReads } from "../workflow/ports/start-reads.js"
import { Store } from "../workflow/ports/store.js"
import { TurnTools } from "../workflow/ports/turn-tools.js"
import { asEngineAction } from "./engine-actions.js"
import { ConverseComposer, driveEnded, noteComposer, steeredMessage, writerLogin } from "./drive.js"

export interface ComposerDrivesShape {
  /** Run the trak's owed conversation turns, if it owes any and none is running. Never waits. */
  readonly kick: (id: TrakId) => Effect.Effect<void>
  /** Whether a conversation turn of this trak's composer is running now. */
  readonly running: (id: TrakId) => Effect.Effect<boolean>
  /**
   * The session the running conversation turn was requested under — what a plan it proposes
   * is filed under — or `undefined` where no turn is running.
   */
  readonly session: (id: TrakId) => Effect.Effect<SessionId | undefined>
  /**
   * Hand a message to the running conversation turn's pipe — `Provider.steer`'s answer, and
   * `false` where no turn is running.
   */
  readonly steer: (id: TrakId, message: SteeredMessage) => Effect.Effect<boolean>
}

export class ComposerDrives extends Context.Tag("app/ComposerDrives")<
  ComposerDrives,
  ComposerDrivesShape
>() {}

/** A conversation turn running: its fiber, and the session its pipe is held by. */
interface ConverseTurn {
  readonly fiber: Fiber.RuntimeFiber<Event, unknown>
  readonly session: SessionId
}

/** A trak being driven: its turn while one runs, and whether a kick came since it read the trak. */
interface Driving {
  readonly turn: ConverseTurn | undefined
  readonly again: boolean
}

type DrivingMap = ReadonlyMap<TrakId, Driving>

const without = (all: DrivingMap, id: TrakId): DrivingMap => {
  const rest = new Map(all)
  rest.delete(id)
  return rest
}

/** Leave in one step with the check, unless a kick came since the driver's last read. */
const leaving = (driving: Ref.Ref<DrivingMap>, id: TrakId) =>
  Ref.modify(driving, (all): readonly [boolean, DrivingMap] =>
    all.get(id)?.again === true ? [false, all] : [true, without(all, id)],
  )

/** A restart owes every turn a person's message was kept for and no turn read. */
const kickOwed = (kick: ComposerDrivesShape["kick"]) =>
  Effect.gen(function* () {
    const store = yield* Store
    for (const id of yield* store.list()) {
      const events = yield* store.events(id)
      if (events.length === 0) continue
      const trak = replayHistory(id, events)
      if (conversationOwed(trak)) yield* kick(id)
    }
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logError("conversations owed at boot not started", cause),
    ),
    Effect.ensuring(Effect.flatMap(StartReads, (reads) => reads.passed("conversations"))),
  )

/**
 * The daemon's conversation turns: a driver per trak, running the turns its composer owes
 * until it owes none — `goalDrivesLayer`'s shape, and its rule that a kick is never lost.
 *
 * **Under the trak's composer permit for the whole turn**, read to ending, so a composer turn
 * the trak's drive runs — a reconsult, a chat at the plan gate — waits for this one and
 * resumes the session it leaves, rather than resuming it from a second end at once.
 *
 * **Its ending is appended through `noteComposer`** — the log permit and no drive — because
 * this runs beside the trak's own drive and moves nothing.
 */
export const composerDrivesLayer = Layer.scoped(
  ComposerDrives,
  Effect.gen(function* () {
    const store = yield* Store
    const locks = yield* Locks
    const provider = yield* Provider
    const scope = yield* Scope.Scope
    const driving = yield* Ref.make<DrivingMap>(new Map())

    const set = (id: TrakId, change: (d: Driving) => Driving) =>
      Ref.update(driving, (all) => {
        const d = all.get(id)
        return d === undefined ? all : new Map(all).set(id, change(d))
      })

    /** Read the trak and start the turn its composer owes; `undefined` where none is owed. */
    const begin = (id: TrakId) =>
      Effect.gen(function* () {
        yield* set(id, (d) => ({ ...d, again: false }))
        const events = yield* store.events(id)
        if (events.length === 0) return undefined
        const trak = replayHistory(id, events)
        if (!owesConversation(trak)) return undefined
        const session = trak.composerSession ?? (yield* (yield* Ids).newSessionId)
        const announced = yield* Ref.make<SessionId | undefined>(undefined)
        const heard = yield* Ref.make<readonly string[]>([])
        const tools = (yield* TurnTools).server?.(id)
        const fiber = yield* Effect.fork(
          withProjectFiles(ConverseComposer(trak, tools, session, announced, heard)),
        )
        yield* set(id, (d) => ({ ...d, turn: { fiber, session } }))
        return fiber
      })

    /**
     * One owed turn, read and run under the composer permit; `false` where none is owed.
     *
     * **Its start and its ending are engine actions.** `running` answers for the turn between
     * them, and a trak that has come to rest is owed no turn at the next boot, so nothing else
     * says that its last one is starting, or that what it said is not on the log yet.
     */
    const once = (id: TrakId) =>
      locks.withComposer(id)(
        Effect.gen(function* () {
          const fiber = yield* asEngineAction(begin(id))
          if (fiber === undefined) return false
          const exit = yield* Fiber.await(fiber)
          yield* asEngineAction(
            Effect.gen(function* () {
              yield* set(id, (d) => (d.turn?.fiber === fiber ? { ...d, turn: undefined } : d))
              if (Exit.isFailure(exit)) return yield* Effect.failCause(exit.cause)
              return yield* noteComposer(id, exit.value)
            }),
          )
          return true
        }),
      )

    const drive = (id: TrakId) =>
      Effect.gen(function* () {
        for (;;) {
          const ran = yield* once(id)
          if (!ran && (yield* leaving(driving, id))) return
        }
      }).pipe(
        // Before the composer permit rather than under it: a composer turn the trak's drive
        // rejoins takes the same permit, and the hold does not keep that one back.
        afterBootHold,
        Effect.catchAllCause((cause) =>
          Effect.andThen(
            Ref.update(driving, (all) => without(all, id)),
            driveEnded(id, cause),
          ),
        ),
      )

    const context = yield* Effect.context<Effect.Effect.Context<ReturnType<typeof drive>>>()

    // Interruptible by name, and in the layer's scope: `goalDrivesLayer` says why.
    const kick = (id: TrakId) =>
      Effect.gen(function* () {
        const starts = yield* Ref.modify(driving, (all): readonly [boolean, DrivingMap] => {
          const d = all.get(id)
          return d === undefined
            ? [true, new Map(all).set(id, { turn: undefined, again: false })]
            : [false, new Map(all).set(id, { ...d, again: true })]
        })
        if (starts) {
          yield* Effect.forkIn(Effect.interruptible(Effect.provide(drive(id), context)), scope)
        }
      })

    yield* Effect.forkIn(Effect.interruptible(kickOwed(kick)), scope)

    return {
      kick,
      running: (id) => Effect.map(Ref.get(driving), (all) => all.get(id)?.turn !== undefined),
      session: (id) => Effect.map(Ref.get(driving), (all) => all.get(id)?.turn?.session),
      steer: (id, message) =>
        Effect.flatMap(Ref.get(driving), (all) => {
          const turn = all.get(id)?.turn
          return turn === undefined ? Effect.succeed(false) : provider.steer(turn.session, message)
        }),
    }
  }),
)

/**
 * Keep a person's word to the trak's composer — the Compose bar — and hand it to the
 * conversation: `holdMessage`'s order, for the composer rather than the step.
 *
 * **On the log first**, so a restart still owes the turn that reads it. Then down the pipe of
 * a conversation turn already running, where it is read at once; and a kick, which starts a
 * turn where none runs and otherwise asks the driver to look again once this one ends. The
 * step running beside it is never told: it is not the step's to read.
 */
export const holdComposerMessage = (
  id: TrakId,
  message: string,
  attachments: readonly Attachment[] | undefined,
  cwd: string,
  by?: UserId,
) =>
  Effect.gen(function* () {
    const key = randomUUID()
    yield* noteComposer(id, Events.composerAsked(key, message, attachments, by))
    const composers = yield* ComposerDrives
    if (yield* composers.running(id)) {
      const steered = yield* steeredMessage(
        yield* Prompts,
        key,
        message,
        attachments ?? [],
        cwd,
        undefined,
        yield* writerLogin({ trak: id }, by),
      )
      yield* composers.steer(id, steered)
    }
    yield* composers.kick(id)
    return yield* ServerResponse.json({ id } satisfies CreatedDto, { status: 202 })
  })
