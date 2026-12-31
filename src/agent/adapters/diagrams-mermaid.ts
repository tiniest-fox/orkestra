// adapter: `Diagrams` answered by the same `mermaid` the client draws with, so a
// diagram accepted here is one the client can render.
//
// **The parser runs in a process of its own, started by the first check and ended once it
// has been idle.** An imported module cannot be unloaded, and a worker thread does not give
// the memory back either: the pages it used stay with the engine after it is terminated.
// Only a process that ends returns them, and most turns write no diagram at all.
//
// **Never through the `Process` port**, which a host may have refuse every spawn on its
// machine. This runs the engine's own code on text, and is handed an empty environment, so
// no secret of the engine's reaches it.
//
// **A parser that dies is not a verdict on the diagram**: every check waiting on it dies
// with it, and the next check starts another.

// oxlint-disable-next-line eslint/no-restricted-imports -- the diagram parser, the engine's own code, which runs no project work
import { type ChildProcess, fork } from "node:child_process"
import { Socket } from "node:net"
import { createInterface } from "node:readline"
import { Console, Duration, Effect, Layer, Schema } from "effect"
import { Diagrams } from "../ports/diagrams.js"

/** What `diagram-parser.ts` sends back. */
const isAnswer = Schema.is(
  Schema.Struct({ id: Schema.Number, reason: Schema.optional(Schema.String) }),
)

/** How long the parser outlives its last answer, so the diagrams of one artifact share a load. */
const IDLE_FOR = Duration.seconds(30)

/** How long one check may take, its load included, before its parser is taken for hung. */
const CHECK_LIMIT = Duration.minutes(1)

interface Parser {
  readonly child: ChildProcess
  /** The checks not yet answered, by the id each was sent under. */
  readonly waiting: Map<number, (answered: Effect.Effect<string | undefined>) => void>
}

/** One parser at a time, and which checks wait on it. Each line it prints goes to `print`. */
const parserAt = (
  entry: string,
  idleFor: Duration.Duration,
  checkLimit: Duration.Duration,
  print: (line: string) => void,
) => {
  let current: Parser | undefined
  let idle: NodeJS.Timeout | undefined
  let lastId = 0

  const end = (parser: Parser): void => {
    if (current === parser) {
      current = undefined
      clearTimeout(idle)
    }
    parser.child.kill("SIGKILL")
  }

  const died = (parser: Parser, why: string): void => {
    end(parser)
    for (const settle of parser.waiting.values()) {
      settle(Effect.die(new Error(`the diagram parser ${why}`)))
    }
    parser.waiting.clear()
  }

  // The engine waits on the parser only while a check does. The timer is a bare one for the
  // same reason: Effect's sleep would hold `ork` open for the whole of it.
  const rest = (parser: Parser): void => {
    parser.child.unref()
    parser.child.channel?.unref()
    idle = setTimeout(() => {
      end(parser)
    }, Duration.toMillis(idleFor)).unref()
  }

  const start = (): Parser => {
    const child = fork(entry, [], {
      // Not this process's own flags: under `tsx` they name a loader the parser does without.
      execArgv: [],
      // Electron's binary boots the app rather than running a script without this.
      env: process.versions["electron"] === undefined ? {} : { ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    })
    if (child.stderr !== null) {
      createInterface({ input: child.stderr, crlfDelay: Infinity }).on("line", print)
      // Never what holds the engine open: see `rest`.
      if (child.stderr instanceof Socket) child.stderr.unref()
    }
    const parser: Parser = { child, waiting: new Map() }
    child.on("message", (message: unknown) => {
      if (!isAnswer(message)) return
      const settle = parser.waiting.get(message.id)
      if (settle === undefined) return
      parser.waiting.delete(message.id)
      if (parser.waiting.size === 0) rest(parser)
      settle(Effect.succeed(message.reason))
    })
    child.on("error", (error) => {
      died(parser, `could not be reached: ${error.message}`)
    })
    child.once("exit", (code, signal) => {
      died(parser, `ended before it answered: ${signal ?? `exit code ${String(code)}`}`)
    })
    return parser
  }

  const check = (source: string) =>
    Effect.async<string | undefined>((resume) => {
      clearTimeout(idle)
      const parser = (current ??= start())
      const id = (lastId += 1)
      // A hung parser is a dead one: it goes at once, whatever else waits on it, or every
      // check that overlaps this one is sent to it too.
      const limit = setTimeout(() => {
        died(parser, "did not answer in time")
      }, Duration.toMillis(checkLimit))
      parser.waiting.set(id, (answered) => {
        clearTimeout(limit)
        resume(answered)
      })
      parser.child.ref()
      parser.child.channel?.ref()
      parser.child.send({ id, source })
      // Interrupted: a parse cannot be called off, so the parser goes with the last check
      // waiting on it.
      return Effect.sync(() => {
        clearTimeout(limit)
        parser.waiting.delete(id)
        if (parser.waiting.size === 0) end(parser)
      })
    })

  const close = Effect.sync(() => {
    if (current !== undefined) end(current)
  })

  return { check, close }
}

/**
 * A function of the parser's own file rather than a value, because where that is differs
 * between the checkout and the build, which is `app/packaged.ts`'s to say.
 */
export const MermaidDiagramsLayer = (
  entry: string,
  idleFor: Duration.Duration = IDLE_FOR,
  checkLimit: Duration.Duration = CHECK_LIMIT,
) =>
  Layer.scoped(
    Diagrams,
    Effect.acquireRelease(
      // On the console of the engine this is built in, since a process may hold several.
      Console.consoleWith(({ unsafe }) =>
        Effect.sync(() => parserAt(entry, idleFor, checkLimit, (line) => unsafe.error(line))),
      ),
      (parser) => parser.close,
    ).pipe(Effect.map((parser) => ({ refusal: parser.check }))),
  )
