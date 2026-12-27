// `request_server`, the one tool a trak's step and a goal's composer share: what it takes,
// and how a call lands on the turn in flight. Who is offered it, and the words a call is
// answered in, are each tool list's own — `trak-tools.ts` and `goals.ts`.

import { Effect, Schema } from "effect"
import { type Asker, type ServerAsk, TurnTools } from "../workflow/ports/turn-tools.js"
import { did, refused, withArgs } from "./tool-answer.js"

export const REQUEST_SERVER = "request_server"

/**
 * The tool's arguments, offered to any turn with a server it may ask its owner for — see
 * `AskingTurn.requestable`. `server` is narrowed to those names where there are any.
 */
export const requestArguments = (requestable: readonly string[]) =>
  Schema.Struct({
    server: requestable.length === 0 ? Schema.String : Schema.Literal(...requestable),
    reason: Schema.NonEmptyTrimmedString,
  })

/**
 * A turn asking its owner for a server: recorded on the turn, which then ends once the CLI
 * has read this answer. Refused for a name the turn may not ask for, and for a second ask.
 */
export const requestServer = (
  asker: Asker,
  requestable: readonly string[],
  args: unknown,
  call: string | undefined,
) =>
  withArgs(requestArguments([]), args, (a) =>
    Effect.gen(function* () {
      if (!requestable.includes(a.server)) {
        return refused({
          serverNotOffered: a.server,
          offeredServers: requestable.map((n) => `\`${n}\``).join(", "),
        })
      }
      const ask: ServerAsk = { server: a.server, reason: a.reason, call }
      switch (yield* (yield* TurnTools).ask(asker, ask)) {
        case "asked":
          return did({ requestedServer: a.server })
        case "again":
          return refused({ alreadyRequested: a.server })
        case "noTurn":
          return refused({ noTurn: true })
      }
    }),
  )
