// An engine as a value: how it started, how it ended, and the way to stop it. What boots is
// `serve-engine.ts`'s; this turns that program's fiber into promises a host waits on.
//
// **Nothing here touches the process.** A process may hold several engines, so one that fails
// or ends says so in a value and leaves its exit code, its signals and its output alone.

import { Console as NodeConsole } from "node:console"
import { Writable } from "node:stream"
import { StringDecoder } from "node:string_decoder"
import type { InspectOptions } from "node:util"
import * as HttpServerError from "@effect/platform/HttpServerError"
import { Cause, Chunk, Console, Data, Effect, Exit, Fiber } from "effect"

/** Where an engine answers, and the bearer its guard accepts for this boot. */
export interface EngineAddress {
  /** The interface bound: loopback, or every one. */
  readonly host: string
  readonly port: number
  readonly token: string
}

/**
 * How a start came out. Each `reason` is the text an engine with a process of its own prints
 * before it exits 1.
 */
export type EngineStart = Data.TaggedEnum<{
  /** It answers requests, and its `daemon.json` is written. */
  Ready: EngineAddress
  /** Stopped by whoever started it. */
  Stopped: {}
  /** The boot refused before it built anything. */
  Refused: { readonly reason: string }
  /** Something else listens on its port; the same start on another port may work. */
  PortTaken: { readonly reason: string }
  /** The boot failed, or the engine ended by itself while it served. */
  Failed: { readonly reason: string }
}>
export const EngineStart = Data.taggedEnum<EngineStart>()

/** How an engine ended. */
export type EngineEnd = Exclude<EngineStart, { readonly _tag: "Ready" }>

/** One engine this process holds. Neither promise rejects. */
export interface EngineHandle {
  /** `Ready` once it answers, or how it ended if it ended first. */
  readonly ready: Promise<EngineStart>
  /** How it ended, once everything it opened is released. */
  readonly ended: Promise<EngineEnd>
  /**
   * End it, or its start, as a SIGTERM ends an engine with a process of its own. Resolves
   * once everything it opened is released, save a host's update that ignores its
   * interruption, which is waited on only briefly; calling it again waits for the same end.
   */
  readonly stop: () => Promise<void>
}

/** The sentence a boot refuses with, before anything is built. */
export class BootRefused extends Data.TaggedError("BootRefused")<{ readonly reason: string }> {}

const portTaken = (error: unknown): boolean =>
  error instanceof HttpServerError.ServeError &&
  error.cause instanceof Error &&
  "code" in error.cause &&
  error.cause.code === "EADDRINUSE"

/**
 * `Cause.isInterruptedOnly`, not `Exit.isInterrupted`: the latter answers *is there an
 * interrupt anywhere in this cause*, and `engineLayers` composes with `Layer.mergeAll` — so
 * one member failing interrupts its siblings and the cause carries an `Interrupt` beside the
 * `Fail`. Read as a stop, a `.orkestra/` that would not load would say nothing.
 */
const endOf = (cause: Cause.Cause<unknown>): EngineEnd => {
  if (Cause.isInterruptedOnly(cause)) return EngineStart.Stopped()
  const failures = Chunk.toReadonlyArray(Cause.failures(cause))
  const refused = failures.find((e) => e instanceof BootRefused)
  if (refused !== undefined) return EngineStart.Refused({ reason: refused.reason })
  // `renderErrorCause` is what makes this readable rather than merely present: the platform
  // wraps a bind failure in a `ServeError` whose own message is "An error has occurred", so
  // without it the report names the wrapper and not the reason.
  const reason = Cause.pretty(cause, { renderErrorCause: true })
  return failures.some(portTaken)
    ? EngineStart.PortTaken({ reason })
    : EngineStart.Failed({ reason })
}

/** Node's own console, so each line reads as it would on stdout, writing whole lines to `log`. */
const nodeConsoleTo = (log: (line: string) => void): NodeConsole => {
  const decoder = new StringDecoder("utf8")
  let rest = ""
  const stream = new Writable({
    write: (chunk: Buffer, _encoding, done) => {
      const lines = (rest + decoder.write(chunk)).split("\n")
      rest = lines.pop() ?? ""
      // A `log` that throws loses the rest of this write and no later one.
      try {
        for (const line of lines) log(line)
      } finally {
        done()
      }
    },
  })
  return new NodeConsole({ stdout: stream, stderr: stream })
}

/**
 * The console every fiber of one engine prints on: `Console.log`, and `Effect.log*` too, whose
 * default logger writes to the console of the fiber that logged.
 */
const consoleOver = (out: NodeConsole): Console.Console => ({
  [Console.TypeId]: Console.TypeId,
  unsafe: out,
  clear: Effect.sync(() => out.clear()),
  group: (options) =>
    Effect.sync(() =>
      options?.collapsed === true ? out.groupCollapsed(options.label) : out.group(options?.label),
    ),
  groupEnd: Effect.sync(() => out.groupEnd()),
  assert: (condition, ...args: readonly unknown[]) =>
    Effect.sync(() => out.assert(condition, ...args)),
  count: (label) => Effect.sync(() => out.count(label)),
  countReset: (label) => Effect.sync(() => out.countReset(label)),
  debug: (...args: readonly unknown[]) => Effect.sync(() => out.debug(...args)),
  dir: (item, options?: InspectOptions) => Effect.sync(() => out.dir(item, options)),
  dirxml: (...args: readonly unknown[]) => Effect.sync(() => out.dirxml(...args)),
  error: (...args: readonly unknown[]) => Effect.sync(() => out.error(...args)),
  info: (...args: readonly unknown[]) => Effect.sync(() => out.info(...args)),
  log: (...args: readonly unknown[]) => Effect.sync(() => out.log(...args)),
  table: (data, properties) =>
    Effect.sync(() => out.table(data, properties === undefined ? undefined : [...properties])),
  time: (label) => Effect.sync(() => out.time(label)),
  timeEnd: (label) => Effect.sync(() => out.timeEnd(label)),
  timeLog: (label, ...args: readonly unknown[]) => Effect.sync(() => out.timeLog(label, ...args)),
  trace: (...args: readonly unknown[]) => Effect.sync(() => out.trace(...args)),
  warn: (...args: readonly unknown[]) => Effect.sync(() => out.warn(...args)),
})

/**
 * Run `boot`, which calls what it is handed once the engine answers and then serves until it
 * is interrupted or fails. Every line it prints goes to `log`, and so does the reason it
 * ended by itself; with no `log`, its lines go to the process's console and the caller has
 * the reason to print.
 */
export const holdEngine = <E>(
  boot: (answering: (at: EngineAddress) => void) => Effect.Effect<never, E>,
  log?: (line: string) => void,
): EngineHandle => {
  const ready = Promise.withResolvers<EngineStart>()
  const ended = Promise.withResolvers<EngineEnd>()
  const program = boot((at) => {
    ready.resolve(EngineStart.Ready(at))
  })
  const out = log === undefined ? undefined : nodeConsoleTo(log)
  const fiber = Effect.runFork(
    out === undefined ? program : Console.withConsole(program, consoleOver(out)),
  )
  fiber.addObserver((exit) => {
    const end = Exit.isFailure(exit) ? endOf(exit.cause) : EngineStart.Stopped()
    // `ended` first, so an entry point that exits on it does so before its start resolves.
    ended.resolve(end)
    ready.resolve(end)
    if ("reason" in end) out?.log(end.reason)
  })
  return {
    ready: ready.promise,
    ended: ended.promise,
    stop: async () => {
      await Effect.runPromise(Fiber.interrupt(fiber))
      await ended.promise
    },
  }
}
