// provider bundle: Codex.
//
// The same three files as `../claude/`, which is the contract for a provider:
//
//   argv.ts       override 1: what to run          (pure logic)
//   normalize.ts  override 2: how to read output   (pure logic)
//   index.ts      the CliProviderSpec              (data only)
//
// Nothing here spawns anything. adapters/cli-provider.ts does that, once, for
// every provider.
//
// Spawning `codex` rather than driving the API buys the same three things it buys
// with `claude`: the person's ChatGPT subscription, the repository's own
// `AGENTS.md` and `.agents/skills`, and a session a human can pick up with
// `codex exec resume <id>` — the id being the one Codex announced, since it takes
// none. Every turn runs with the sandbox open; a read-only step's restriction is
// stated in its prompt and not enforced.
//
// Selected by a model name qualified with this spec's name — `codex/gpt-5.6-sol`
// in `models.yaml`.

import type { CliProviderSpec } from "../../ports/provider.js"
import {
  CODEX_API_KEY,
  CODEX_READ_ONLY_TOOLS,
  codexArgv,
  codexAttending,
  codexDialogue,
  codexMcpRequest,
  codexResumeLine,
  codexRolloutFile,
  codexRolloutFor,
  codexRolloutNamed,
  codexSessionsDir,
} from "./argv.js"
import {
  codexLoginRefused,
  codexMcpAnswer,
  codexMcpReply,
  codexNormalizer,
  codexRolloutLine,
} from "./normalize.js"

export const codexSpec: CliProviderSpec = {
  name: "codex",
  command: "codex",
  argv: codexArgv,
  // One reader per spawn: the answer is the last message before the turn ends and
  // the usage is every call's count added, which no line says on its own.
  normalizer: codexNormalizer,
  // `codex app-server` takes a turn only on a thread it has been asked to open, so
  // the prompt travels in the third request of a dialogue rather than at spawn. The
  // pipe stays open for the length of the turn and the server exits when it closes,
  // which the harness does once the answer is in and the dialogue owes nothing. The
  // same dialogue frames a message a person sends mid-turn, as `turn/steer`. No
  // per-task stop: that is `StreamJson`'s, and Codex reports no background work to stop.
  promptDelivery: { _tag: "Dialogue", dialogue: codexDialogue },
  // 0 when its stdin closes, whatever the turn did, and 137 on a kill. A failed turn
  // and a refused request are both reported in-band, so the code is read only where
  // neither an answer nor an error arrived.
  failOnNonZeroExit: true,
  // `thread/resume` takes the id the thread request's answer announced, verbatim —
  // and so does `codex exec resume <id>`, typed by a person.
  resume: { _tag: "ReportedId" },
  // One sandbox setting, no per-tool deny list, and the sandbox is open by decision.
  toolRestriction: { _tag: "PromptOnly" },
  readOnlyTools: CODEX_READ_ONLY_TOOLS,
  // No system-prompt flag, so the brief travels in the prompt body — once.
  brief: { _tag: "PromptBody" },
  // The per-call reading and the model's window are read from the rollout Codex
  // keeps under its home, named for the thread it announced.
  sessionLog: {
    _tag: "File",
    under: codexSessionsDir,
    isFor: codexRolloutFor,
    read: codexRolloutLine,
  },
  // JSON-RPC requests on the app server's pipe, numbered clear of the dialogue's own.
  // Codex tells no MCP server that views are understood, so a server that checks
  // before offering a tool with a view offers none here.
  mcp: {
    _tag: "Requests",
    request: codexMcpRequest,
    reply: codexMcpReply,
    answer: codexMcpAnswer,
    attending: codexAttending,
  },
  env: {},
  // The two credentials a host may hand a turn, one at a time, each the value one of the
  // sign-ins below is made from. Both are `signInWrite`'s and `signInPiped`'s, so the harness
  // hands a spawn neither from the engine's environment: only from the turn's own `signIn`.
  // Named here so a host learns them, and so an engine tool's answer redacts them.
  credentials: ["CODEX_ACCESS_TOKEN", CODEX_API_KEY],
  // Its servers travel in the thread request, down the pipe, and never on argv.
  mcpConfigFile: () => undefined,
  // Copied between a sandbox and this machine under a name the id gives, so a resume on a
  // remade sandbox finds it: Codex files it under the moment the thread started, and the
  // engine moves it to that name in the sandbox after every turn.
  sessionFile: codexRolloutFile,
  sessionFiled: { under: ".codex/sessions", named: codexRolloutNamed },
  signInFile: ".codex/auth.json",
  // A turn handed an access token signs in from a `CODEX_HOME` of its own, written by
  // `codex login --with-access-token` reading the token on stdin — the route the CLI's own
  // help names — and removed when the turn ends. Its `sessions` is a link to the default
  // home's, so a later turn of any owner resumes the thread and a person's
  // `codex exec resume` there finds it. Not yet tried with a real ChatGPT Business or
  // Enterprise token: the CLI accepts only an agent-identity JWT there, and whether such a
  // token is one is unsettled. No route that writes no file is known for this token:
  // `CODEX_ACCESS_TOKEN` in the server's environment signed nothing in, though only fake
  // values were tried; a login under ephemeral storage lasts only as long as the login's own
  // process; and the pipe's `chatgptAuthTokens` takes a ChatGPT OAuth token and an account
  // id, which is another credential.
  signInWrite: {
    variable: "CODEX_ACCESS_TOKEN",
    args: ["login", "--with-access-token"],
    home: "CODEX_HOME",
    turns: ".codex/turns",
    shared: [".codex/sessions"],
    refused: codexLoginRefused,
  },
  // A turn handed an API key signs in down the pipe, in memory alone — see `codexArgv` and
  // `codexDialogue` — so it writes no file and needs no home of its own.
  signInPiped: CODEX_API_KEY,
  resumeLine: codexResumeLine,
  // No hook is configured for it, so its turn starts once setup has ended.
  setupGate: { _tag: "None" },
  // Its shell takes PATH from a snapshot of the login profile and puts its own bundled
  // directory, holding `rg`, ahead of everything: only `BASH_ENV` gets a shim there first.
  pathByBashEnv: true,
  // Its hooks are configured in its home, which the engine does not write.
  callChanges: undefined,
}
