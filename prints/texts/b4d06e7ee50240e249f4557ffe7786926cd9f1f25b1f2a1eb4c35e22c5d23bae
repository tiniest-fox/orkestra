import { Context, Data, Effect, Either } from "effect"
import type { ProcessSpec } from "../../agent/ports/process.js"
import type { McpServer, SignIn } from "../../agent/types/session.js"
import type { SpawnStage } from "../../agent/types/spawn-stage.js"
import {
  connectionsOf,
  type DeclaredServer,
  hostUnasked,
  type ResolvedServers,
  resolveServers,
} from "../domain/mcp-servers.js"
import type { UserId } from "../domain/trak.js"
import { runnerFilesNow } from "../../vcs/ports/runners.js"

/**
 * The project's env script did not produce an environment: it exited non-zero, it
 * timed out, it never started, or it could not be spawned. `reason` names the script and carries its
 * stderr, because that is the only account of what went wrong.
 */
export class EnvironmentFailed extends Data.TaggedError("EnvironmentFailed")<{
  readonly reason: string
  /** The runners-only guard's refusal of the script's spawn — see `ProcessFailed`. */
  readonly runnersOnly?: string
  /** The ref holding the sandbox's uncommitted changes — see `ProcessFailed`. */
  readonly carried?: string
}> {}

/**
 * The environment a spawn in a worktree is given over what the engine inherited — see
 * `Library.env`. Here rather than on `Process`, because `Process` is also how the engine
 * runs `git` and `gh`, and those never run the script.
 *
 * **Fails, unlike `Checks`, and the caller decides what that means**: a check that could
 * not get its environment is a check that failed, and a turn that could not is
 * `TurnFailed` — the same two answers a script that cannot be spawned already gets.
 */
export interface EnvironmentShape {
  /**
   * Sources the script in `cwd` and answers what it left exported, already stripped of
   * the engine's own variables. Empty, and nothing spawned, for a project without one.
   * `onStage` hears how far the script's spawn has got — see `ProcessSpec.onStage`. The
   * script's `timeout_seconds` counts from when the script itself starts. One that never
   * starts is ended after 10 minutes, except for a caller that passes `onStage`: that caller
   * limits the stages itself.
   * `placed` is laid on the script's spawn, so it runs where the spawn it serves will.
   * The script is handed `sandboxFlag` for where that is, and what it exports of it is
   * stripped with the rest of the engine's own.
   */
  readonly capture: (
    cwd: string,
    onStage?: (stage: SpawnStage) => Effect.Effect<void>,
    placed?: Pick<ProcessSpec, "inProject" | "passOnly">,
  ) => Effect.Effect<Readonly<Record<string, string>>, EnvironmentFailed>
  /**
   * The engine's own process environment, read when asked, which is where the host
   * hands an engine its named secrets. What fills a `${NAME}` in the host's servers — never
   * `capture`'s result, which a goal's composer and a view press do not run.
   */
  readonly engine: Effect.Effect<Readonly<Record<string, string | undefined>>>
  /**
   * The variables of `engine` that whoever started the engine set from a secret, or handed
   * it as one, read when asked, whose values the engine tools take out of what they answer.
   * None on an engine nobody hosts; a host's adapter may name some.
   */
  readonly secretNames: Effect.Effect<readonly string[]>
  /** The MCP servers the host lists, and what it has for each it signs in to — see `Connections`. */
  readonly connection: Connections
  /**
   * What an agent spawn for a turn `owner` owns signs in with, asked of the host before
   * every spawn; or why the turn may not run, which parks it. An engine no host started asks
   * nothing and runs every spawn on what it inherited. `cli` is the CLI the turn runs,
   * `signInFile` whether it signs in through a file rather than a variable, and `server`
   * whether the turn runs on the engine's machine rather than in a sandbox — which, from two
   * users, only the first user's credential may. A sandboxed turn on a CLI that signs in
   * through a file runs only where `signIn.env` carries the token that CLI's
   * `CliProviderSpec.signInWrite` names, from which the file is written in the sandbox, or
   * the value its `CliProviderSpec.signInPiped` names, which signs it in down the CLI's pipe.
   */
  readonly credential: (ask: {
    readonly owner: UserId | undefined
    readonly cli: string
    readonly signInFile: boolean
    readonly server: boolean
  }) => Effect.Effect<Either.Either<TurnCredential, string>>
  /** Tell the host the CLI failed a turn on authentication with `given`. Never fails. */
  readonly credentialRefused: (given: GivenCredential) => Effect.Effect<void>
  /**
   * The login the host knows each of `users` by, asked whenever a prompt names who wrote a
   * message — never kept on a log, so a renamed person is named by their new login. A user
   * the host does not answer for is left out, and the prompt names them by their id. An
   * engine no host started answers none. Never fails.
   */
  readonly logins: (users: readonly UserId[]) => Effect.Effect<ReadonlyMap<UserId, string>>
}

/** A host user's credential a spawn ran on, by slot — what a refusal of it names. */
export interface GivenCredential {
  readonly user: string
  readonly name: string
  readonly setAt: number
}

/** What one spawn signs in with: nothing of its own where both are absent. */
export interface TurnCredential {
  readonly signIn?: SignIn
  readonly given?: GivenCredential
}

/**
 * Why the engine has no token for a `Connection` server. `asked` is false where it holds no
 * key to ask a host with, and true where the host was asked and gave none, or could not be
 * reached.
 */
export class ConnectionUnavailable extends Data.TaggedError("ConnectionUnavailable")<{
  readonly reason: string
  readonly asked: boolean
}> {}

/**
 * The servers the host lists for a session, and the two ways a `Connection` among them is
 * reached: by the stdio server a session's CLI starts on this machine, and by the engine's
 * own route, which forwards each request from a session in a sandbox.
 *
 * Every ask names the user who owns the turn, or `undefined` for a turn nobody owns, as
 * `credential` does: which servers a user has connected, and the token for one, are that
 * user's answer.
 */
export interface Connections {
  /**
   * The servers one session of `owner`'s turn dials, as the host lists them, `${NAME}`
   * unfilled; or why the host could not be asked. Asked at every session start, so a server
   * added in Settings reaches the next turn. The only source of a session's declared servers.
   */
  readonly servers: (
    owner: UserId | undefined,
  ) => Effect.Effect<Either.Either<readonly DeclaredServer[], string>>
  /**
   * The server a session starts for `owner`'s sign-in stored as `name`, or why it has none:
   * the engine holds no key from a host, or the host will not hand it a token for `name`.
   */
  readonly server: (
    owner: UserId | undefined,
    name: string,
    url: string,
  ) => Effect.Effect<Either.Either<McpServer, string>>
  /** A token to send to `url` for one request of `owner`'s turn, fetched at each ask. */
  readonly token: (
    owner: UserId | undefined,
    name: string,
    url: string,
  ) => Effect.Effect<string, ConnectionUnavailable>
}

/**
 * What one session of `owner`'s turn dials of the servers the host lists: each `Connection`
 * asked of the host, then every server resolved against the engine's environment, with the
 * backup file's `secrets:` withheld from it. A host that cannot be asked costs its servers
 * and one line, never the turn.
 */
export const declaredServers = (
  environment: EnvironmentShape,
  owner: UserId | undefined,
): Effect.Effect<ResolvedServers> =>
  Effect.gen(function* () {
    const listed = yield* environment.connection.servers(owner)
    if (Either.isLeft(listed)) return hostUnasked(listed.left)
    const { backup } = yield* runnerFilesNow
    const dialed = yield* Effect.forEach(
      connectionsOf(listed.right),
      (server) =>
        Effect.map(
          environment.connection.server(owner, server.name, server.url),
          (answer): [string, Either.Either<McpServer, string>] => [server.name, answer],
        ),
      { concurrency: "unbounded" },
    )
    return resolveServers(
      listed.right,
      yield* environment.engine,
      new Map(dialed),
      backup?.secrets ?? [],
    )
  })

/**
 * What `setup.sh`, `teardown.sh`, `env.sh` and a checkout's units — its jobs, tool installs
 * and processes — are told of where they run, and nothing else is: `1` in a sandbox under
 * the project's runner, `0` on the engine's machine — never unset, so a script can tell an
 * engine older than this apart from one on this machine. Part of the contract
 * `docs/worktrees.md` and `docs/jobs.md` publish.
 */
export const sandboxFlag = (sandboxed: boolean): Readonly<Record<string, string>> => ({
  ORKESTRA_SANDBOX: sandboxed ? "1" : "0",
})

export class Environment extends Context.Tag("workflow/Environment")<
  Environment,
  EnvironmentShape
>() {}
