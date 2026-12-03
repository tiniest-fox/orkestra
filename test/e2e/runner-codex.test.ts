// A turn on a CLI that signs in through a file, where its checkout is in a sandbox: the turn
// signs in from a home of its own, written just before it runs from the access token the
// host handed it, through the CLI's own login command reading the token on stdin, and the
// home is removed when the turn ends. A turn the host handed no token is refused before it
// spawns. The same turn with no sandbox runs as it always has.
//
// The sandbox is a fake that places every checkout in one, so every turn here shares one
// sandbox and one `$HOME`, as the project's sandbox does for several owners; the contract
// tier holds the real one to its guarantees. The login is the real codex adapter's, spawning
// a stand-in for `codex` that keeps what it was handed beside the home it is given.

import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Either, Layer, Ref } from "effect"
import { describe, expect, it } from "vitest"
import { makeCliProvider } from "../../src/agent/adapters/cli-provider.js"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Provider } from "../../src/agent/ports/provider.js"
import { codexSpec } from "../../src/agent/providers/codex/index.js"
import type { Library } from "../../src/library/types/library.js"
import { Events } from "../../src/workflow/domain/event.js"
import { UserId } from "../../src/workflow/domain/trak.js"
import { Environment, type TurnCredential } from "../../src/workflow/ports/environment.js"
import { advance } from "../../src/workflow/runtime.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { composer, runFlow, runFlowWithAgentLog, step, stepRuns } from "../support/flow.js"
import { act, createAndStart, expectState, human, logTags } from "../support/scenario.js"
import { library } from "../support/library.js"
import { onPrompt, refusesSignInOn, reply } from "../support/scripted-agent.js"
import { type HostHeard, hostCredentials } from "../support/scripted-environment.js"

// Bare, so the one scripted CLI answers it, and the fake below says it is Codex's.
const CODEX = "gpt-5.4"

const OWNER = UserId.make("gh:583231")
const TAKER = UserId.make("gh:2")
const TOKEN = "eyJhbGciOiJSUzI1NiJ9.owner-access-token.signature"
const TAKER_TOKEN = "eyJhbGciOiJSUzI1NiJ9.taker-access-token.signature"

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
 * A stand-in for `codex` under a fresh `$HOME`. At each login it appends to files beside the
 * homes, which outlive them: `argv` its arguments, `homes` the `CODEX_HOME` it was given,
 * `found` every other turn's sign-in file it could see, and `written` the file it wrote,
 * permissions first. `fails` is what it prints on exit 1 in place of writing anything.
 */
const standIn = (fails?: string) => {
  const dir = mkdtempSync(join(tmpdir(), "codex-"))
  const home = join(dir, "home")
  const command = join(dir, "codex")
  writeFileSync(
    command,
    [
      "#!/bin/sh",
      'printf "%s\\n" "$*" >> "$HOME/argv"',
      'printf "%s\\n" "$CODEX_HOME" >> "$HOME/homes"',
      'for f in "$HOME"/.codex/turns/*/auth.json; do [ -e "$f" ] && cat "$f" >> "$HOME/found"; done',
      fails === undefined
        ? 'cat > "$CODEX_HOME/auth.json"; ls -l "$CODEX_HOME/auth.json" | cut -c1-10 >> "$HOME/written"; cat "$CODEX_HOME/auth.json" >> "$HOME/written"'
        : `echo ${JSON.stringify(fails)} >&2; exit 1`,
      "",
    ].join("\n"),
  )
  chmodSync(command, 0o755)
  return { home, command }
}

/**
 * The scripted CLI answering for Codex: its models sign in through `~/.codex/auth.json`,
 * from a home the real codex adapter makes, running `command` in place of `codex`.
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
          signIn: adapter.signIn ?? registry.signIn,
        })),
    )

/** What the host hands `user`: their access token, as the variable the codex spec names. */
const handed = (user: UserId, token: string): TurnCredential => ({
  signIn: { env: { CODEX_ACCESS_TOKEN: token }, withhold: [] },
  given: { user, name: "CODEX_ACCESS_TOKEN", setAt: 1 },
})
const HANDED = handed(OWNER, TOKEN)

/**
 * A host handing each owner their own token — `OWNER`'s for a turn nobody owns — with every
 * turn's `$HOME` at `home`, as one sandbox's is.
 */
const host = (home: string, tokens: ReadonlyMap<UserId, string> = new Map()) => {
  const heard = Effect.runSync(Ref.make<HostHeard>({ asked: [], refused: [] }))
  const answer = Effect.runSync(
    Ref.make((ask: HostHeard["asked"][number]): Either.Either<TurnCredential, string> => {
      const owner = ask.owner ?? OWNER
      return Either.right(handed(owner, tokens.get(owner) ?? TOKEN))
    }),
  )
  const layer = Layer.effect(
    Environment,
    Effect.map(Environment, (environment) => ({
      ...environment,
      capture: () => Effect.succeed({ HOME: home }),
    })),
  ).pipe(Layer.provide(hostCredentials(answer, heard)))
  return { heard, layer }
}

const read = (path: string): string => readFileSync(path, "utf8")
const lines = (path: string): readonly string[] =>
  existsSync(path) ? read(path).trim().split("\n") : []

/** The turn homes left under `home`: none, once every turn has ended. */
const turnsLeft = (home: string): readonly string[] => {
  const turns = join(home, ".codex", "turns")
  return existsSync(turns) ? readdirSync(turns) : []
}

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
  it("signs the turn in from a home of its own, written from the token on stdin and never on argv", async () => {
    const { home, command } = standIn()
    const { heard, layer } = host(home)
    await sandboxed(
      [composer("work"), step(1, "work", reply.artifact("ran in the sandbox"))],
      (id, agentLog) =>
        Effect.gen(function* () {
          const done = yield* createAndStart(id, "Add a --json flag")
          expectState(done, "AwaitingHuman", 1)
          const runs = stepRuns(yield* agentLog)
          expect(runs).toHaveLength(1)
          // Once, for the step: the composer's model signs in through no file.
          expect(lines(join(home, "argv"))).toEqual(["login --with-access-token"])
          expect(read(join(home, "argv"))).not.toContain(TOKEN)
          expect(lines(join(home, "homes"))).toEqual([
            join(home, ".codex", "turns", runs[0]?.sessionId ?? ""),
          ])
          expect(lines(join(home, "written"))).toEqual(["-rw-------", TOKEN])
          // The home went with the turn; the sessions it linked to stay for a resume.
          expect(turnsLeft(home)).toEqual([])
          expect(existsSync(join(home, ".codex", "sessions"))).toBe(true)
          expect((yield* Ref.get(heard)).refused).toEqual([])
        }),
      command,
      layer,
    )
  })

  it("signs in again for the turn that resumes the thread, the home removed between", async () => {
    const { home, command } = standIn()
    const { layer } = host(home)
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
          expect(lines(join(home, "argv"))).toHaveLength(2)
          expect(lines(join(home, "homes"))).toHaveLength(2)
          expect(turnsLeft(home)).toEqual([])
        }),
      command,
      layer,
    )
  })

  it("leaves no owner's token where another owner's turn in the same sandbox can find it", async () => {
    const { home, command } = standIn()
    const { layer } = host(
      home,
      new Map([
        [OWNER, TOKEN],
        [TAKER, TAKER_TOKEN],
      ]),
    )
    await sandboxed(
      [
        composer("work", "work"),
        step(1, "work", reply.artifact("v1")),
        step(2, "work", reply.artifact("v2")),
      ],
      (id, agentLog) =>
        Effect.gen(function* () {
          yield* advance(
            id,
            Events.trakCreated("Add a --json flag", undefined, "manual", false, OWNER),
          )
          yield* act(id, 0, human.approve())
          // The trak changes hands between the two turns, so each runs on its owner's token.
          yield* advance(id, Events.ownerChanged(OWNER, TAKER))
          expectState(yield* act(id, 1, human.approve()), "AwaitingHuman", 2)
          expect(stepRuns(yield* agentLog)).toHaveLength(2)
          expect(lines(join(home, "written"))).toEqual([
            "-rw-------",
            TOKEN,
            "-rw-------",
            TAKER_TOKEN,
          ])
          // Neither login saw a sign-in file but the one it was about to write.
          expect(lines(join(home, "found"))).toEqual([])
          expect(turnsLeft(home)).toEqual([])
        }),
      command,
      layer,
    )
  })
})

describe("a CLI that signs in through a file, under a runner, whose token is turned down", () => {
  it("tells the host its token was refused where the login turns the token down", async () => {
    const { home, command } = standIn(
      "Error logging in with access token: failed to decode agent identity JWT: invalid agent identity JWT format",
    )
    const { heard, layer } = host(home)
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
          expect(turnsLeft(home)).toEqual([])
        }),
      command,
      layer,
    )
  })

  it("tells the host nothing where the login fails for a reason that is not the token", async () => {
    const { home, command } = standIn("Error: No space left on device (os error 28)")
    const { heard, layer } = host(home)
    await sandboxed(
      [composer("work"), step(1, "work", reply.artifact("ran in the sandbox"))],
      (id, agentLog) =>
        Effect.gen(function* () {
          const done = yield* createAndStart(id, "Add a --json flag")
          expect(done.state).toMatchObject({ _tag: "Failed", kind: "provider" })
          const error = done.state._tag === "Failed" ? done.state.error : ""
          expect(error).toContain("No space left on device")
          expect(stepRuns(yield* agentLog)).toEqual([])
          expect((yield* Ref.get(heard)).refused).toEqual([])
        }),
      command,
      layer,
    )
  })

  it("tells the host its token was refused where the provider turns the turn down", async () => {
    const { home, command } = standIn()
    const { heard, layer } = host(home)
    await sandboxed(
      [composer("work"), refusesSignInOn(/artifact named/)],
      (id) =>
        Effect.gen(function* () {
          const done = yield* createAndStart(id, "Add a --json flag")
          expect(done.state).toMatchObject({ _tag: "Failed", kind: "provider" })
          expect((yield* Ref.get(heard)).refused).toEqual([HANDED.given])
          expect(turnsLeft(home)).toEqual([])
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
