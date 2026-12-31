// A git remote that accepts the connection and then says nothing, which is what a host that
// has stopped answering looks like to git: the command waits on a read that never ends.

import { createServer, type Socket } from "node:net"
import { Effect, type Scope } from "effect"

export interface SilentOrigin {
  readonly url: string
  /** Resolves once a git has connected, and so is waiting for an answer. */
  readonly reached: Effect.Effect<void>
  /** How many times git has connected: every question, fetch and push that got this far. */
  readonly connections: () => number
}

/** One listening on a port of its own until the scope closes. */
export const silentOrigin: Effect.Effect<SilentOrigin, never, Scope.Scope> = Effect.map(
  Effect.acquireRelease(
    Effect.promise(async () => {
      const held = new Set<Socket>()
      const server = createServer((socket) => {
        held.add(socket)
        // A killed git resets the connection, and an unheard `error` would end the test run.
        socket.on("error", () => undefined)
      })
      const reached = new Promise<void>((resolve) => server.once("connection", () => resolve()))
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
      return { server, held, reached }
    }),
    ({ server, held }) =>
      Effect.promise(async () => {
        for (const socket of held) socket.destroy()
        await new Promise((resolve) => server.close(resolve))
      }),
  ),
  ({ server, held, reached }) => {
    const at = server.address()
    if (at === null || typeof at === "string") throw new Error("the silent origin has no port")
    return {
      url: `git://127.0.0.1:${String(at.port)}/repo.git`,
      reached: Effect.promise(() => reached),
      connections: () => held.size,
    }
  },
)
