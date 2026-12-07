// A turn on a CLI that signs in through a file, where its checkout is in a sandbox: the turn
// signs in from a home of its own, written just before it runs from the access token the
// host handed it, through the CLI's own login command reading the token on stdin, and the
// home is removed when the turn ends. A turn handed an API key instead signs in down the
// app server's pipe and writes nothing. A turn the host handed neither is refused before it
// spawns. The same turn with no sandbox runs as it always has.
//
// The sandbox is a fake that places every checkout in one, so every turn here shares one
// sandbox and one `$HOME`, as the project's sandbox does for several owners; the contract
// tier holds the real one to its guarantees. The login is the real codex adapter's, spawning
// a stand-in for `codex` that keeps what it was handed beside the home it is given; an API
// key's whole turn is the real adapter's, against a stand-in app server.

import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { Effect, Either, Layer, Ref } from "effect"
import { describe, expect, it } from "vitest"
import { makeCliProvider } from "../../src/agent/adapters/cli-provider.js"
import { NodeProcessLayer } from "../../src/agent/adapters/process-node.js"
import { Provider } from "../../src/agent/ports/provider.js"
import { SessionId, type SessionRequest } from "../../src/agent/types/session.js"
import { SessionEntry, SpawnedEntry } from "../../src/agent/types/transcript-entry.js"
import { codexSpec } from "../../src/agent/providers/codex/index.js"
import type { Library } from "../../src/library/types/library.js"
import { Events } from "../../src/workflow/domain/event.js"
import { type TrakId, UserId } from "../../src/workflow/domain/trak.js"
import { Environment, type TurnCredential } from "../../src/workflow/ports/environment.js"
import { Runs } from "../../src/workflow/ports/runs.js"
import { Store } from "../../src/workflow/ports/store.js"
import { advance } from "../../src/workflow/runtime.js"
import { Sandboxes, type SandboxesShape } from "../../src/vcs/ports/sandboxes.js"
import { composer, runFlow, runFlowWithAgentLog, step, stepRuns } from "../support/flow.js"
import { act, createAndStart, expectState, human, logTags } from "../support/scenario.js"
import { library } from "../support/library.js"
import {
  crashesOn,
  onPrompt,
  refusesSignInOn,
  reply,
  type Turn,
} from "../support/scripted-agent.js"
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

/** Every checkout in one sandbox, whose session copies change nothing. */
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
  copyHomeBack: () => Effect.void,
  copyHomeIn: () => Effect.succeed(true),
  awake: () => Effect.succeed(0),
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
 * `found` every other turn's sign-in file it could see, `written` the file it wrote,
 * permissions first, and `rollouts` the thread's rollout it found, or `none`. It stands in
 * for the app server too: where it found no rollout it writes one, named as Codex names
 * one, for the session its home is named for. `fails` is what it prints on exit 1 in place
 * of writing anything.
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
      'id="${CODEX_HOME##*/}"; s="$HOME/.codex/sessions"',
      'found=$(find "$s" -name "rollout-*-$id.jsonl" 2>/dev/null)',
      'if [ -n "$found" ]; then echo "${found#"$HOME"/}" >> "$HOME/rollouts"; else echo none >> "$HOME/rollouts"; mkdir -p "$s/2026/12/03"; echo started > "$s/2026/12/03/rollout-2026-12-03T10-00-00-$id.jsonl"; fi',
      "",
    ].join("\n"),
  )
  chmodSync(command, 0o755)
  return { home, command }
}

/**
 * The scripted CLI answering for Codex: its models sign in through `~/.codex/auth.json`,
 * from a home the real codex adapter makes, running `command` in place of `codex`, and their
 * sessions are filed and moved as the real adapter files and moves a rollout.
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
          sessionFileFor: (model: string, cwd: string, id: SessionId) =>
            model === CODEX
              ? adapter.sessionFile?.(cwd, id)
              : registry.sessionFileFor(model, cwd, id),
          settleSession: (req: SessionRequest, id: SessionId) =>
            req.model === CODEX && adapter.settleSession !== undefined
              ? adapter.settleSession(req, id)
              : registry.settleSession(req, id),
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
  sandbox: SandboxesShape = everyCheckoutSandboxed,
) =>
  runFlowWithAgentLog(
    turns,
    (id, agentLog, checksLog, repoDir) =>
      body(id, agentLog, checksLog, repoDir).pipe(
        Effect.provideService(Sandboxes, sandbox),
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

const copy = (from: string, to: string) => {
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(from, to)
}
const newer = (a: string, b: string) =>
  existsSync(a) && (!existsSync(b) || statSync(a).mtimeMs > statSync(b).mtimeMs)

/**
 * One sandbox whose home is `sandbox`, copying a session file to and from `engine`, this
 * machine's home, as the runner layer does: in only where the engine's copy is newer.
 */
const copyingBetween = (sandbox: string, engine: string): SandboxesShape => {
  return {
    ...everyCheckoutSandboxed,
    copyHomeBack: (_trak, path) =>
      Effect.sync(() => {
        if (existsSync(join(sandbox, path))) copy(join(sandbox, path), join(engine, path))
      }),
    copyHomeIn: (_trak, path) =>
      Effect.sync(() => {
        if (newer(join(engine, path), join(sandbox, path))) {
          copy(join(engine, path), join(sandbox, path))
        }
        return existsSync(join(sandbox, path))
      }),
  }
}

describe("a codex thread under a runner, resumed on a sandbox made again", () => {
  it("finds its rollout, kept on this machine under a name the thread id gives", async () => {
    const { home, command } = standIn()
    const engine = mkdtempSync(join(tmpdir(), "engine-home-"))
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
          const thread = stepRuns(yield* agentLog)[0]?.sessionId ?? ""
          const kept = `.codex/sessions/orkestra/rollout-1970-01-01T00-00-00-${thread}.jsonl`
          // Moved to that name in the sandbox, and copied out.
          expect(read(join(engine, kept))).toBe("started\n")
          expect(readdirSync(join(home, ".codex", "sessions", "2026", "12", "03"))).toEqual([])
          // The sandbox is lost and made again, with nothing in its home.
          rmSync(join(home, ".codex"), { recursive: true })
          const answered = yield* act(id, 1, human.chat("why only list?"))
          expectState(answered, "AwaitingHuman", 1)
          expect(stepRuns(yield* agentLog)[1]?.resumeFrom).toBe(thread)
          // The first turn found none and wrote it; the resume found the copy put back.
          expect(lines(join(home, "rollouts"))).toEqual(["none", kept])
        }),
      command,
      layer,
      copyingBetween(home, engine),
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
          expect(done.state).toMatchObject({ cannotRun: "signed_out" })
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
          expect(done.state).not.toHaveProperty("cannotRun")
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

/** The thread the dead engine's command announced, and the command it left running. */
const LIVE = SessionId.make("00000000-0000-4000-8000-0000000000aa")
const EXEC = "exec-left-running"

/**
 * The step's first turn ends with the engine, its command left running — and, where `left`,
 * the turn home the dead engine never removed still in the sandbox; a restart rejoins the
 * command.
 * Mirrors `rejoin.test.ts`, whose subject is the rejoin itself.
 */
const restartedOver = (id: TrakId, home: string, left: boolean) =>
  Effect.gen(function* () {
    const failed = yield* createAndStart(id, "Add a --json flag")
    expect(failed.failedFrom?._tag).toBe("AgentWorking")
    if (left) {
      const dir = join(home, ".codex", "turns", LIVE)
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, "auth.json"), TOKEN, { mode: 0o600 })
    }
    const store = yield* Store
    yield* store.appendTranscript(id, SpawnedEntry.make({ pid: 7, execId: EXEC, position: 1 }))
    yield* store.appendTranscript(id, SessionEntry.make({ id: LIVE, position: 1 }))
    return yield* Effect.scoped(
      Effect.gen(function* () {
        yield* (yield* Runs).turn(id, {
          step: 1,
          sessionId: LIVE,
          agentPid: undefined,
          agentStart: undefined,
          usage: undefined,
          estimate: undefined,
          rejoin: EXEC,
        })
        return yield* advance(id, Events.restarted(LIVE))
      }),
    )
  })

/**
 * The rejoined command answering, whether the layer rejoined it or spawned it afresh — and
 * what sign-in its home held when it did, which a fresh spawn reads.
 */
const rejoinedIn = (home: string) => {
  const held: string[] = []
  const turn: Turn = {
    label: "rejoined",
    when: (r) => {
      if (r.reattach !== EXEC) return false
      const file = join(home, ".codex", "turns", r.sessionId, "auth.json")
      held.push(existsSync(file) ? read(file).trim() : "none")
      return true
    },
    reply: reply.artifact("the work, finished after the restart"),
  }
  return { turn, held }
}

describe("a codex turn under a runner, rejoined after the engine restarted", () => {
  it("removes the turn home the dead engine left, once the turn ends", async () => {
    const { home, command } = standIn()
    const { heard, layer } = host(home)
    const { turn } = rejoinedIn(home)
    await sandboxed(
      [composer("work"), crashesOn(/Do the work/, "the engine went away"), turn],
      (id, agentLog) =>
        Effect.gen(function* () {
          const after = yield* restartedOver(id, home, true)
          expectState(after, "AwaitingHuman", 1)
          expect((yield* agentLog).requests.at(-1)?.reattach).toBe(EXEC)
          expect(turnsLeft(home)).toEqual([])
          expect((yield* Ref.get(heard)).refused).toEqual([])
        }),
      command,
      layer,
    )
  })

  it("signs a rejoin the layer spawns afresh in, into the same home, before it runs", async () => {
    const { home, command } = standIn()
    const { layer } = host(home)
    const { turn, held } = rejoinedIn(home)
    await sandboxed(
      [composer("work"), crashesOn(/Do the work/, "the engine went away"), turn],
      (id) =>
        Effect.gen(function* () {
          // As a sandbox made again holds it: no home for the turn, which a fresh spawn of the
          // command would start in.
          yield* restartedOver(id, home, false)
          expect(held).toEqual([TOKEN])
          expect(lines(join(home, "homes")).at(-1)).toBe(join(home, ".codex", "turns", LIVE))
          expect(read(join(home, "argv"))).not.toContain(TOKEN)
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
          expect(done.state).toMatchObject({
            _tag: "Failed",
            kind: "provider",
            cannotRun: "no_credential",
          })
          const error = done.state._tag === "Failed" ? done.state.error : ""
          expect(error).toContain("codex signs in through ~/.codex/auth.json, a file,")
          expect(error).toContain(
            "the host handed this turn no CODEX_ACCESS_TOKEN or CODEX_API_KEY to sign it in with",
          )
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

const KEY = "sk-owner-api-key-0000"
/** The thread the stand-in opens on its first spawn. */
const SERVED_THREAD = "01a23d81-0000-7000-8000-000000000000"

/**
 * A stand-in for `codex app-server` under a fresh `$HOME`, answering the dialogue the real
 * codex adapter writes. Beside the home it keeps what it was handed: `argv` its arguments
 * per spawn, `env` every `CODEX_*` and `OPENAI_*` variable it inherited, `received` each
 * request, and `signins` every `auth.json` under `$HOME` when the turn starts, or `none`.
 * A fresh thread writes a rollout where Codex would; a resumed one records in `rollouts`
 * whether it found one. Each turn answers with the next of `answers`; where `refused`, the
 * turn fails as Codex fails one on a key the API turns down.
 */
const appServer = (answers: readonly string[], refused = false) => {
  const dir = mkdtempSync(join(tmpdir(), "codex-app-server-"))
  const home = join(dir, "home")
  const command = join(dir, "codex")
  writeFileSync(join(dir, "answers.json"), JSON.stringify(answers))
  writeFileSync(
    command,
    `#!${process.execPath}
const fs = require("node:fs")
const path = require("node:path")
const readline = require("node:readline")
const home = process.env.HOME
const keep = (file, line) => fs.appendFileSync(path.join(home, file), line + "\\n")
fs.mkdirSync(home, { recursive: true })
keep("argv", process.argv.slice(2).join(" "))
for (const [name, value] of Object.entries(process.env)) {
  if (/^(CODEX|OPENAI)_/.test(name)) keep("env", name + "=" + value)
}
const answers = JSON.parse(fs.readFileSync(${JSON.stringify(join(dir, "answers.json"))}, "utf8"))
const turn = fs.readFileSync(path.join(home, "argv"), "utf8").trim().split("\\n").length - 1
const answer = answers[Math.min(turn, answers.length - 1)]
const sessions = path.join(home, ".codex", "sessions")
const find = (under, test) => {
  if (!fs.existsSync(under)) return []
  return fs.readdirSync(under, { recursive: true }).filter(test).map((f) => path.join(under, f))
}
const say = (o) => process.stdout.write(JSON.stringify(o) + "\\n")
let thread
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const m = JSON.parse(line)
  keep("received", line)
  if (m.method === "initialize") say({ id: m.id, result: { userAgent: "stand-in" } })
  if (m.method === "account/login/start") {
    say({ id: m.id, result: { type: m.params.type } })
    say({ method: "account/updated", params: { authMode: "apikey", planType: null, reason: null } })
  }
  if (m.method === "thread/start") {
    thread = ${JSON.stringify(SERVED_THREAD.slice(0, -1))} + turn
    fs.mkdirSync(path.join(sessions, "2026", "12", "03"), { recursive: true })
    fs.writeFileSync(path.join(sessions, "2026", "12", "03", "rollout-2026-12-03T10-00-00-" + thread + ".jsonl"), "started\\n")
    say({ id: m.id, result: { thread: { id: thread } } })
  }
  if (m.method === "thread/resume") {
    thread = m.params.threadId
    const found = find(sessions, (f) => f.endsWith("-" + thread + ".jsonl"))
    keep("rollouts", found.length === 0 ? "none" : path.relative(home, found[0]))
    say({ id: m.id, result: { thread: { id: thread } } })
  }
  if (m.method === "turn/start") {
    const signins = find(home, (f) => path.basename(f) === "auth.json")
    keep("signins", signins.length === 0 ? "none" : signins.join(" "))
    const id = "turn-" + turn
    const scope = { threadId: thread, turnId: id }
    say({ id: m.id, result: { turn: { id } } })
    if (${JSON.stringify(refused)}) {
      const error = {
        message: "unexpected status 401 Unauthorized: Incorrect API key provided: sk-own************0000., auth error code: invalid_api_key",
        codexErrorInfo: { httpConnectionFailed: { httpStatusCode: 401 } },
      }
      say({ method: "error", params: { error, willRetry: false, ...scope } })
      say({ method: "turn/completed", params: { threadId: thread, turn: { id, status: "failed", error } } })
    } else {
      say({ method: "item/completed", params: { item: { type: "agentMessage", id: "msg", text: answer, phase: "final_answer" }, ...scope } })
      say({ method: "turn/completed", params: { threadId: thread, turn: { id, status: "completed", error: null } } })
    }
  }
})
`,
  )
  chmodSync(command, 0o755)
  return { home, command }
}

/**
 * The flow's registry with every turn on `CODEX` run by the real codex adapter, spawning
 * `command` in place of `codex` — the dialogue, the sign-in and the session filing all its own.
 */
const codexServedBy =
  (command: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(
      makeCliProvider({ ...codexSpec, command }).pipe(Effect.provide(NodeProcessLayer)),
      (adapter) =>
        Effect.updateService(effect, Provider, (registry) => ({
          ...registry,
          run: (req: SessionRequest) =>
            req.model === CODEX ? adapter.run(req) : registry.run(req),
          cliFor: (model: string) => (model === CODEX ? "codex" : registry.cliFor(model)),
          resumeFor: (model: string) =>
            model === CODEX ? adapter.resume : registry.resumeFor(model),
          signInFileFor: (model: string) => (model === CODEX ? adapter.signInFile : undefined),
          signIn: (req: SessionRequest, required: boolean) =>
            req.model === CODEX && adapter.signIn !== undefined
              ? adapter.signIn(req, required)
              : registry.signIn(req, required),
          sessionFileFor: (model: string, cwd: string, id: SessionId) =>
            model === CODEX
              ? adapter.sessionFile?.(cwd, id)
              : registry.sessionFileFor(model, cwd, id),
          settleSession: (req: SessionRequest, id: SessionId) =>
            req.model === CODEX && adapter.settleSession !== undefined
              ? adapter.settleSession(req, id)
              : registry.settleSession(req, id),
        })),
    )

/** A host handing every turn `KEY`, as the API key variable the codex spec names. */
const keyHost = (home: string) => {
  const given = { user: OWNER, name: "CODEX_API_KEY", setAt: 1 }
  const heard = Effect.runSync(Ref.make<HostHeard>({ asked: [], refused: [] }))
  const answer = Effect.runSync(
    Ref.make<(ask: HostHeard["asked"][number]) => Either.Either<TurnCredential, string>>(() =>
      Either.right({ signIn: { env: { CODEX_API_KEY: KEY }, withhold: [] }, given }),
    ),
  )
  const layer = Layer.effect(
    Environment,
    Effect.map(Environment, (environment) => ({
      ...environment,
      capture: () => Effect.succeed({ HOME: home }),
    })),
  ).pipe(Layer.provide(hostCredentials(answer, heard)))
  return { heard, layer, given }
}

/** Every request a stand-in received, by method, its `apiKey` read back where it has one. */
const received = (home: string): readonly { method: string; apiKey?: string }[] =>
  lines(join(home, "received")).map((line) => {
    const parsed: unknown = JSON.parse(line)
    const method =
      typeof parsed === "object" && parsed !== null && "method" in parsed
        ? String(parsed.method)
        : ""
    const params =
      typeof parsed === "object" && parsed !== null && "params" in parsed ? parsed.params : {}
    const apiKey =
      typeof params === "object" && params !== null && "apiKey" in params
        ? String(params.apiKey)
        : undefined
    return apiKey === undefined ? { method } : { method, apiKey }
  })

/** The method of every request a stand-in received, in order. */
const methodsOf = (home: string): readonly string[] => received(home).map((r) => r.method)

/** A flow whose `work` turns run on the real codex adapter, every checkout in a sandbox. */
const servedSandboxed = (
  turns: Parameters<typeof runFlowWithAgentLog>[0],
  body: Parameters<typeof runFlowWithAgentLog>[1],
  command: string,
  layer: Layer.Layer<Environment>,
  sandbox: SandboxesShape = everyCheckoutSandboxed,
) =>
  runFlowWithAgentLog(
    turns,
    (id, agentLog, checksLog, repoDir) =>
      body(id, agentLog, checksLog, repoDir).pipe(
        Effect.provideService(Sandboxes, sandbox),
        codexServedBy(command),
      ),
    workOnCodex(),
    undefined,
    undefined,
    undefined,
    layer,
  )

/** `body` with `vars` set in the engine's own environment, put back however it ends. */
const withEngineEnv = async (
  vars: Readonly<Record<string, string>>,
  body: () => Promise<void>,
): Promise<void> => {
  const before = Object.fromEntries(Object.keys(vars).map((name) => [name, process.env[name]]))
  Object.assign(process.env, vars)
  try {
    await body()
  } finally {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
}

describe("a codex turn under a runner, handed an OpenAI API key", () => {
  it("signs the app server in down the pipe, writes no sign-in file, and puts the key on no command line", async () => {
    const { home, command } = appServer([reply.artifact("ran on the key")])
    const { heard, layer } = keyHost(home)
    await servedSandboxed(
      [composer("work")],
      (id) =>
        Effect.gen(function* () {
          expectState(yield* createAndStart(id, "Add a --json flag"), "AwaitingHuman", 1)
          expect(methodsOf(home)).toEqual([
            "initialize",
            "initialized",
            "account/login/start",
            "thread/start",
            "turn/start",
          ])
          expect(received(home)[2]).toEqual({ method: "account/login/start", apiKey: KEY })
          expect(lines(join(home, "argv"))).toEqual([
            'app-server -c cli_auth_credentials_store="ephemeral"',
          ])
          // No login command ran, no home of its own was made, and no file holds the key.
          expect(lines(join(home, "signins"))).toEqual(["none"])
          expect(turnsLeft(home)).toEqual([])
          expect(existsSync(join(home, ".codex", "auth.json"))).toBe(false)
          expect(lines(join(home, "env"))).toEqual([])
          expect((yield* Ref.get(heard)).refused).toEqual([])
        }),
      command,
      layer,
    )
  })

  it("hands the spawn neither the engine's own OpenAI key nor a Codex key it inherited", async () => {
    const { home, command } = appServer([reply.artifact("ran on the key")])
    const { layer } = keyHost(home)
    const turn = () =>
      servedSandboxed(
        [composer("work")],
        (id) =>
          Effect.gen(function* () {
            expectState(yield* createAndStart(id, "Add a --json flag"), "AwaitingHuman", 1)
            expect(lines(join(home, "env"))).toEqual([])
            expect(received(home)[2]).toEqual({ method: "account/login/start", apiKey: KEY })
          }),
        command,
        layer,
      )
    await withEngineEnv({ OPENAI_API_KEY: "sk-engine-own", CODEX_API_KEY: "sk-engine-codex" }, turn)
  })

  it("signs in again on the turn that resumes the thread, on a sandbox made again", async () => {
    const { home, command } = appServer([
      reply.artifact("Added --json to `list` only"),
      reply.prose("The other commands take no options."),
    ])
    const engine = mkdtempSync(join(tmpdir(), "engine-home-"))
    const { layer } = keyHost(home)
    await servedSandboxed(
      [composer("work")],
      (id) =>
        Effect.gen(function* () {
          yield* createAndStart(id, "Add a --json flag")
          const kept = `.codex/sessions/orkestra/rollout-1970-01-01T00-00-00-${SERVED_THREAD}.jsonl`
          expect(read(join(engine, kept))).toBe("started\n")
          // The sandbox is lost and made again, with nothing in its home.
          rmSync(join(home, ".codex"), { recursive: true })
          expectState(yield* act(id, 1, human.chat("why only list?")), "AwaitingHuman", 1)
          expect(methodsOf(home)).toEqual([
            "initialize",
            "initialized",
            "account/login/start",
            "thread/start",
            "turn/start",
            "initialize",
            "initialized",
            "account/login/start",
            "thread/resume",
            "turn/start",
          ])
          // The resume found the rollout copied back in, under the thread it asked for.
          expect(lines(join(home, "rollouts"))).toEqual([kept])
          expect(lines(join(home, "signins"))).toEqual(["none", "none"])
        }),
      command,
      layer,
      copyingBetween(home, engine),
    )
  })
})

describe("a codex turn under a runner, whose API key is turned down", () => {
  it("fails the turn as `auth` and tells the host where the API turns the key down", async () => {
    const { home, command } = appServer([""], true)
    const { heard, layer, given } = keyHost(home)
    await servedSandboxed(
      [composer("work")],
      (id) =>
        Effect.gen(function* () {
          const done = yield* createAndStart(id, "Add a --json flag")
          expect(done.state).toMatchObject({ _tag: "Failed", kind: "provider" })
          const error = done.state._tag === "Failed" ? done.state.error : ""
          expect(error).toContain("invalid_api_key")
          expect((yield* Ref.get(heard)).refused).toEqual([given])
        }),
      command,
      layer,
    )
  })
})
