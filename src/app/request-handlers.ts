// The request handlers of one engine still running, so that its stop can wait for them.
//
// The platform runs each handler on a fiber no scope holds, and interrupts it when its
// connection closes without waiting for it to end. The engine's layers would then be released
// under a handler still killing its child or finishing an append, and where the process goes on
// it could overlap the same project's next engine.

import { type Context, Effect, Fiber, Option, type Scope, Supervisor } from "effect"

/**
 * Every fiber the server starts for a request. Only those: a fiber a handler forks has a parent,
 * and one that outlives its handler belongs to a layer, which ends it when it is released.
 */
class Handlers extends Supervisor.AbstractSupervisor<void> {
  readonly value = Effect.void
  readonly running = new Set<Fiber.RuntimeFiber<unknown, unknown>>()

  override onStart<A, E, R>(
    _context: Context.Context<R>,
    _effect: Effect.Effect<A, E, R>,
    parent: Option.Option<Fiber.RuntimeFiber<unknown, unknown>>,
    fiber: Fiber.RuntimeFiber<A, E>,
  ): void {
    if (Option.isNone(parent)) this.running.add(fiber)
  }

  override onEnd<A, E>(_exit: unknown, fiber: Fiber.RuntimeFiber<A, E>): void {
    this.running.delete(fiber)
  }
}

export interface RequestHandlers {
  /** `serve`, with every handler it starts counted here. */
  readonly counted: <A, E, R>(serve: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
  /**
   * As the scope closes, waits until every handler and its finalizers have ended. Opened before
   * the server in the same scope, so that this runs once the server takes no more requests.
   */
  readonly awaited: Effect.Effect<void, never, Scope.Scope>
}

export const requestHandlers = (): RequestHandlers => {
  const handlers = new Handlers()
  return {
    counted: Effect.supervised(handlers),
    // Waited for and not interrupted: the platform interrupts each one whose answer was cut off,
    // and one that has answered is only finishing.
    awaited: Effect.addFinalizer(() => Effect.suspend(() => Fiber.awaitAll([...handlers.running]))),
  }
}
