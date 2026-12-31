// The request handlers of one engine still running, so that its stop can wait for them.
//
// The platform runs each handler on a fiber no scope holds, and interrupts it when its
// connection closes without waiting for it to end. The engine's layers would then be released
// under a handler still killing its child or finishing an append, and where the process goes on
// it could overlap the same project's next engine.
//
// So a handler has to end once its connection has closed, or that wait has no end: see
// `endingOnClose`. No time limit stands in for it, since a handler may be doing real work.

import * as HttpApp from "@effect/platform/HttpApp"
import * as HttpServer from "@effect/platform/HttpServer"
import * as HttpServerError from "@effect/platform/HttpServerError"
import type * as HttpServerRequest from "@effect/platform/HttpServerRequest"
import * as NodeHttpServerRequest from "@effect/platform-node/NodeHttpServerRequest"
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

const isCallback = (value: unknown): value is () => void => typeof value === "function"

/**
 * Before each response is sent: make sending it end when the connection closes.
 *
 * The platform sends most bodies, and every answer to a `HEAD`, by waiting uninterruptibly for
 * the callback of Node's `end`. Node never calls it for a response queued behind another on a
 * connection that closed, nor for one ended after its connection closed. The platform does not
 * interrupt such a handler either, taking an ended response for one that was sent.
 *
 * Done here rather than in a response class handed to the server, because the platform makes
 * the response to an upgrade request itself; and only now, because asking for that response
 * any earlier would stop a route from upgrading.
 */
const endingOnClose: HttpApp.PreResponseHandler = (request, response) =>
  Effect.withFiberRuntime((fiber) => {
    const node = NodeHttpServerRequest.toServerResponse(request)
    const end = node.end.bind(node)
    Object.assign(node, {
      end: (...args: unknown[]): unknown => {
        const sent = args.at(-1)
        const ended: unknown = Reflect.apply(end, undefined, args)
        // The callback resumes a fiber, which hears the first call alone. A response to an
        // upgrade request may be made over a socket already closed, and reports no close.
        if (isCallback(sent)) {
          if (node.destroyed || node.socket?.destroyed === true) sent()
          else node.once("close", sent)
        }
        return ended
      },
    })
    // And a body sent in a way that can be interrupted, such as a form.
    node.once("close", () => {
      if (!node.writableFinished) fiber.unsafeInterruptAsFork(HttpServerError.clientAbortFiberId)
    })
    return Effect.succeed(response)
  })

export interface RequestHandlers {
  /** Serve `app`, with every handler that starts counted here. */
  readonly serve: <E, R>(
    app: HttpApp.Default<E, R>,
  ) => Effect.Effect<
    void,
    never,
    HttpServer.HttpServer | Scope.Scope | Exclude<R, HttpServerRequest.HttpServerRequest>
  >
  /**
   * As the scope closes, waits until every handler and its finalizers have ended. Opened before
   * the server in the same scope, so that this runs once the server takes no more requests.
   */
  readonly awaited: Effect.Effect<void, never, Scope.Scope>
}

export const requestHandlers = (): RequestHandlers => {
  const handlers = new Handlers()
  return {
    serve: (app) =>
      HttpServer.serveEffect()(
        Effect.zipRight(HttpApp.appendPreResponseHandler(endingOnClose), app),
      ).pipe(Effect.supervised(handlers)),
    // Waited for and not interrupted: the platform interrupts each one whose answer was cut off,
    // and one that has answered is only finishing.
    awaited: Effect.addFinalizer(() => Effect.suspend(() => Fiber.awaitAll([...handlers.running]))),
  }
}
