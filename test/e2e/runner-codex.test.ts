// A turn on a CLI that signs in through a file, where its checkout is in a sandbox: the
// file is written there first, from the access token the host handed the turn, through the
// CLI's own login command reading it on stdin. A turn the host handed no token is refused
// before it spawns. The same turn with no sandbox runs as it always has.
//
// The sandbox is a fake that places every checkout in one, which is all the choice reads;
// the contract tier holds the real one to its guarantees. The login is the real codex
// adapter's, spawning a stand-in for `codex` that keeps what it was handed.

import { chmodSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Either, Layer, Ref } from "effect"
import { describe, expect, it } from "vitest"
import { makeCliProvider } from "../../src/agent/adapters/cli-provider.js"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Provider } from "../../src/agent/ports/provider.js"
import { codexSpec } from "../../src/agent/providers/codex/index.js"
import type { Library } from "../../src/library/types/library.js"
import { UserId } from "../../src/workflow/domain/trak.js"
import { Environment, type TurnCredential } from "../../src/workflow/ports/environment.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { composer, runFlow, runFlowWithAgentLog, step, stepRuns } from "../support/flow.js"
import { createAndStart, expectState, human, act, logTags } from "../support/scenario.js"
import { library } from "../support/library.js"
import { onPrompt, refusesSignInOn, reply } from "../support/scripted-agent.js"
import { type HostHeard, hostCredentials } from "../support/scripted-environment.js"

// Bare, so the one scripted CLI answers it, and the fake below says it is Codex's.
const CODEX = "gpt-5.4"

const OWNER = UserId.make("gh:583231")
const TOKEN = "eyJhbGciOiJSUzI1NiJ9.codex-access-token.signature"

/** The fixture fleet, with `work` on a model whose CLI signs in through a file. */
const workOnCodex = (): Library => {
  const lib = library()
  const work = lib.agents.get("work")
  if (work === undefined) throw new Error("the fixture fleet lost its `work` agent")
  return { ...lib, agents: new Map(lib.agents).set("work", { ...work, model: CODEX }) }
}

const unused = Effect.die("not reached by these turns")

/** Every checkout in a sandbox, and nothing else of one reached. */
const everyCheckoutSandboxed: SandboxesShape = {
  inUse: Effect.succeed(true),
  holds: () => Effect.succeed(true),
  placeOf: (path) => Effect.succeed({ trak: "scenario-trak", path }),
  project: Effect.succeed(undefined),
  create: () => unused,
  status: () => unused,
  idOf: () => Effect.succeed(undefined),
  list: unused,
  release: () => unused,
  kill: () => unused,
  expose: () => unused,
  reach: () => unused,
  healthThrough: () => unused,
  transfer: () => unused,
  retried: () => unused,
  place: () => unused,
  write: () => unused,
  collect: () => unused,
  moveOut: () => unused,
  readInside: () => unused,
  stats: () => unused,
  copyHomeBack: () => unused,
  copyHomeIn: () => unused,
  awake: () => unused,
  lost: () => unused,
  resuming: () => Effect.succeed(false),
  remakeWith: () => unused,
  stopIdleUnder: () => unused,
  waitingBy: () => unused,
  rebuild: () => unused,
  rebuildOf: () => unused,
  leftBehindTo: () => Effect.void,
  asWork: (work) => work,
  shell: () => unused,
}

/**
 * A stand-in for `codex` in a fresh home: it appends its arguments to `argv` there and,
 * as `codex login` does, writes stdin to `auth.json` — or turns the token down with exit 1
 * where `refuses`.
 */
const standIn = (refuses = false) => {
  const dir = mkdtempSync(join(tmpdir(), "codex-"))
  const home = join(dir, "home")
  const command = join(dir, "codex")
  writeFileSync(
    command,
    [
      "#!/bin/sh",
      'mkdir -p "$CODEX_HOME"',
      'printf "%s\\n" "$*" >> "$CODEX_HOME/argv"',
      refuses
        ? 'echo "failed to decode agent identity JWT" >&2; exit 1'
        : '(umask 077; cat > "$CODEX_HOME/auth.json")',
      "",
    ].join("\n"),
  )
  chmodSync(command, 0o755)
  return { home, command }
}

/**
 * The scripted CLI answering for Codex: its models sign in through `~/.codex/auth.json`,
 * written by the real codex adapter running `command` in place of `codex`.
 */
const codexSignsInByFile =
  (command = "codex") =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(
      makeCliProvider({ ...codexSpec, command }).pipe(Effect.provide(NodeProcessLayer)),
      (adapter) =>
        Effect.updateService(effect, Provider, (registry) => ({
          ...registry,
          cliFor: (model: string) => (model === CODEX ? "codex" : registry.cliFor(model)),
          signInFileFor: (model: string) => (model === CODEX ? ".codex/auth.json" : undefined),
          writeSignIn: adapter.writeSignIn ?? registry.writeSignIn,
        })),
    )

/** The host handing the owner's access token over, as the variable the codex spec names. */
const HANDED: TurnCredential = {
  signIn: { env: { CODEX_ACCESS_TOKEN: TOKEN }, withhold: [] },
  given: { user: OWNER, name: "CODEX_ACCESS_TOKEN", setAt: 1 },
}

/** A host answering every ask with `credential`, and every turn's env pointing Codex at `home`. */
const host = (credential: TurnCredential, home: string) => {
  const heard = Effect.runSync(Ref.make<HostHeard>({ asked: [], refused: [] }))
  const answer = Effect.runSync(
    Ref.make(
      (_: HostHeard["asked"][number]): Either.Either<TurnCredential, string> =>
        Either.right(credential),
    ),
  )
  const layer = Layer.effect(
    Environment,
    Effect.map(Environment, (environment) => ({
      ...environment,
      capture: () => Effect.succeed({ CODEX_HOME: home }),
    })),
  ).pipe(Layer.provide(hostCredentials(answer, heard)))
  return { heard, layer }
}

const read = (path: string): string => readFileSync(path, "utf8")

/**
 * A flow with every checkout in a sandbox and `work` on Codex, whose login is `command`,
 * under the host `layer` — or the scripted environment, where the host hands nothing.
 */
const sandboxed = (
  turns: Parameters<typeof runFlowWithAgentLog>[0],
  body: Parameters<typeof runFlowWithAgentLog>[1],
  command?: string,
  layer?: Layer.Layer<Environment>,
) =>
  runFlowWithAgentLog(
    turns,
    (id, agentLog, checksLog, repoDir) =>
      body(id, agentLog, checksLog, repoDir).pipe(
        Effect.provideService(Sandboxes, everyCheckoutSandboxed),
        codexSignsInByFile(command),
      ),
    workOnCodex(),
    undefined,
    undefined,
    undefined,
    layer,
  )

describe("a CLI that signs in through a file, under a runner, handed a token", () => {
  it("writes the file from the token on stdin, never on argv, before the turn spawns", async () => {
    const { home, command } = standIn()
    const { heard, layer } = host(HANDED, home)
    await sandboxed(
      [composer("work"), step(1, "work", reply.artifact("ran in the sandbox"))],
      (id, agentLog) =>
        Effect.gen(function* () {
          const done = yield* createAndStart(id, "Add a --json flag")
          expectState(done, "AwaitingHuman", 1)
          expect(stepRuns(yield* agentLog)).toHaveLength(1)
          expect(read(join(home, "auth.json")).trim()).toBe(TOKEN)
          expect(statSync(join(home, "auth.json")).mode & 0o777).toBe(0o600)
          // Once, for the step: the composer's model signs in through no file.
          expect(read(join(home, "argv"))).toBe("login --with-access-token\n")
          expect(read(join(home, "argv"))).not.toContain(TOKEN)
          expect((yield* Ref.get(heard)).refused).toEqual([])
        }),
      command,
      layer,
    )
  })

  it("writes it again for the turn that resumes the thread", async () => {
    const { home, command } = standIn()
    const { layer } = host(HANDED, home)
    await sandboxed(
      [
        composer("work"),
        step(1, "work", reply.artifact("Added --json to `list` only")),
        onPrompt(/why only list/, reply.prose("The other commands take no options."), "ask"),
      ],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* createAndStart(id, "Add a --json flag")
          const answered = yield* act(id, 1, human.chat("why only list?"))
          expectState(answered, "AwaitingHuman", 1)
          const runs = stepRuns(yield* agentLog)
          expect(runs).toHaveLength(2)
          expect(runs[1]?.resumeFrom).toBe(runs[0]?.sessionId)
          expect(read(join(home, "argv"))).toBe(
            "login --with-access-token\nlogin --with-access-token\n",
          )
        }),
      command,
      layer,
    )
  })

  it("tells the host its token was refused where the login turns it down, and never spawns the turn", async () => {
    const { home, command } = standIn(true)
    const { heard, layer } = host(HANDED, home)
    await sandboxed(
      [composer("work"), step(1, "work", reply.artifact("ran in the sandbox"))],
      (id, agentLog) =>
        Effect.gen(function* () {
          const done = yield* createAndStart(id, "Add a --json flag")
          expect(done.state).toMatchObject({ _tag: "Failed", kind: "provider" })
          const error = done.state._tag === "Failed" ? done.state.error : ""
          expect(error).toContain("failed to decode agent identity JWT")
          expect(stepRuns(yield* agentLog)).toEqual([])
          expect((yield* Ref.get(heard)).refused).toEqual([HANDED.given])
        }),
      command,
      layer,
    )
  })

  it("tells the host its token was refused where the provider turns the turn down", async () => {
    const { home, command } = standIn()
    const { heard, layer } = host(HANDED, home)
    await sandboxed(
      [composer("work"), refusesSignInOn(/artifact named/)],
      (id) =>
        Effect.gen(function* () {
          const done = yield* createAndStart(id, "Add a --json flag")
          expect(done.state).toMatchObject({ _tag: "Failed", kind: "provider" })
          expect((yield* Ref.get(heard)).refused).toEqual([HANDED.given])
        }),
      command,
      layer,
    )
  })
})

describe("a CLI that signs in through a file, handed no token", () => {
  it("fails the turn with the reason under a runner, and never spawns it", async () => {
    await sandboxed(
      [composer("work"), step(1, "work", reply.artifact("ran in the sandbox"))],
      (id, agentLog) =>
        Effect.gen(function* () {
          const done = yield* createAndStart(id, "Add a --json flag")
          expect(done.state).toMatchObject({ _tag: "Failed", kind: "provider" })
          const error = done.state._tag === "Failed" ? done.state.error : ""
          expect(error).toContain("codex signs in through ~/.codex/auth.json, a file,")
          expect(error).toContain("the host handed this turn no CODEX_ACCESS_TOKEN")
          expect(error).toContain(CODEX)
          expect(yield* logTags(id)).toContain("TurnFailed")
          expect(stepRuns(yield* agentLog)).toEqual([])
        }),
    )
  })

  it("runs the same turn where the checkout is on this machine", async () => {
    await runFlow(
      [composer("work"), step(1, "work", reply.artifact("ran here"))],
      (id) =>
        Effect.gen(function* () {
          const done = yield* createAndStart(id, "Add a --json flag")
          expect(done.state._tag).toBe("AwaitingHuman")
        }).pipe(codexSignsInByFile()),
      workOnCodex(),
    )
  })
})
