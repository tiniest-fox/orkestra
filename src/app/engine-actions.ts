// Whether the engine is doing something that no trak's drive carries: a merge on GitHub, a
// goal ending with its checkout removed, a notification on its way to a phone, git in the
// project's own checkout, a refused merge the forge sweep is to try again, a composer turn's
// start and ending.
//
// `Drives` answers for everything that goes through a drive. These do not, so nothing else in
// memory says they are going, and the rest report would read an engine halfway through one as
// at rest. `EngineActions` is for the actors that merge, end a goal, notify or run a
// composer's turn; `HostGit` counts its own work the same way.
//
// **A hand-over leaves no gap only where the next is counted before the last is let go**: an
// actor starts `HostGit.afterMerge` inside its `during`, and `forkIn` counts before it forks.

import { Context, Effect, type Fiber, Layer, Ref, type Scope } from "effect"

export interface WorkCount {
  /** Run `work`, counted until it has ended, however it ends. */
  readonly during: <A, E, R>(work: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
  /** Fork `work` into `scope`, counted from before this returns until the fiber has ended. */
  readonly forkIn: <A, E, R>(
    work: Effect.Effect<A, E, R>,
    scope: Scope.Scope,
  ) => Effect.Effect<Fiber.RuntimeFiber<A, E>, never, R>
  /** Whether anything counted is going. */
  readonly going: Effect.Effect<boolean>
}

export const workCount: Effect.Effect<WorkCount> = Effect.map(Ref.make(0), (count) => {
  const enter = Ref.update(count, (n) => n + 1)
  const leave = Ref.update(count, (n) => n - 1)
  return {
    during: (work) =>
      Effect.acquireUseRelease(
        enter,
        () => work,
        () => leave,
      ),
    // Uninterruptible around the fork alone: an interruption between the count and the fork
    // would leave the count up for good.
    forkIn: (work, scope) =>
      Effect.uninterruptibleMask((restore) =>
        Effect.zipRight(enter, Effect.forkIn(Effect.ensuring(restore(work), leave), scope)),
      ),
    going: Effect.map(Ref.get(count), (n) => n > 0),
  }
})

export class EngineActions extends Context.Tag("app/EngineActions")<EngineActions, WorkCount>() {}

export const EngineActionsLayer = Layer.effect(EngineActions, workCount)

/** `EngineActions.during`, for an actor that holds the service in its environment. */
export const asEngineAction = <A, E, R>(work: Effect.Effect<A, E, R>) =>
  Effect.flatMap(EngineActions, (actions) => actions.during(work))
