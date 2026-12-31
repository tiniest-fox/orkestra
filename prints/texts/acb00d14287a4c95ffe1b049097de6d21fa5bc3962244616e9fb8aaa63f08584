// port: the environment of one engine, where a host handed that engine one as a value.
//
// Several engines may run in one process, each for a project with credentials of its own, so
// what an engine spawns or reads takes a project's variables from here and never from
// `process.env`. **`engineEnv` is the one place the two meet**: an adapter that reads
// `process.env` itself hands one project's agent another's token, and nothing fails.
//
// Provided under every layer `engineLayers` builds rather than passed to each, so an adapter
// a host builds itself, such as a `machine` over `NodeProcessLayer`, reads the same one.

import { homedir } from "node:os"
import { Context, Effect, Option } from "effect"

/** An environment as `process.env` types it: a name that is unset may be there as `undefined`. */
export type Env = Readonly<Record<string, string | undefined>>

/** The whole environment a host handed this engine, `PATH` and `HOME` included. */
export class EngineEnv extends Context.Tag("agent/EngineEnv")<EngineEnv, Env>() {}

/**
 * This engine's environment, to read at each use: the one it was handed, and nothing of
 * `process.env` beside it, or `process.env` where it was handed none. Asked as a layer is
 * built, since only layers are built over `EngineEnv`: a route asks `Environment.engine`.
 */
export const engineEnv: Effect.Effect<() => Env> = Effect.map(
  Effect.serviceOption(EngineEnv),
  Option.match({
    onNone: () => () => process.env,
    onSome: (handed) => () => handed,
  }),
)

/** The home directory `env` names, as a child given `env` finds it; this user's where it names none. */
export const homeOf = (env: Env): string => {
  const home = env["HOME"]
  return home === undefined || home === "" ? homedir() : home
}
