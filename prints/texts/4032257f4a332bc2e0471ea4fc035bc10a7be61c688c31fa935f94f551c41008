// logic: override point 1 of 2 for the Claude provider — what to run.
// Pure and independently testable; adding a provider means writing a sibling.

import type { Dialogue } from "../../types/dialogue.js"
import type { McpRequest } from "../../types/mcp.js"
import {
  McpServer,
  type PermissionMode,
  type PromptImage,
  type SessionId,
  type SessionRequest,
  type SeedGate,
  type SettingsParts,
  type SetupGate,
  WAITED_SECONDS,
} from "../../types/session.js"

/** Our four-way choice onto claude's --permission-mode vocabulary. */
const PERMISSION_FLAG: Record<PermissionMode, string> = {
  read: "plan",
  edit: "acceptEdits",
  auto: "auto",
  full: "bypassPermissions",
}

/**
 * What `toolAccess: "read-only"` means to claude specifically — the default the
 * spec carries, not a list this file reads.
 *
 * `claudeArgv` takes the names as an argument rather than closing over them, so
 * a spec spread with a wider list (`pnpm real:trak` adds `Bash` and `Task`)
 * reaches the flag and not only the prompt. Closing over the constant made that
 * override decorative, and the demo printed a clamp it was not applying.
 */
export const CLAUDE_READ_ONLY_TOOLS: readonly string[] = ["Edit", "Write", "NotebookEdit"]

/**
 * The configuration file's own JSON: `type: "stdio"` for a server the CLI starts,
 * `type: "http"` for a streamable-HTTP one it dials. Values are written as they are,
 * credentials included, which is why this is a file the harness writes for the spawn
 * and never `--mcp-config`'s inline form — argv is readable by every process on the
 * machine. `undefined` for a session handed no server.
 */
export const claudeMcpConfigFile = (req: SessionRequest): string | undefined =>
  req.mcpServers === undefined
    ? undefined
    : JSON.stringify({
        mcpServers: Object.fromEntries(
          Object.entries(req.mcpServers).map(([name, server]) => [
            name,
            {
              ...McpServer.$match(server, {
                Stdio: ({ command, args, env }) => ({ type: "stdio", command, args, env }),
                Http: ({ url, headers }) => ({
                  type: "http",
                  url,
                  ...(headers === undefined ? {} : { headers }),
                }),
              }),
              // Milliseconds, per server, over `MCP_TOOL_TIMEOUT`.
              ...(server.timeoutSeconds === undefined
                ? {}
                : { timeout: server.timeoutSeconds * 1000 }),
            },
          ]),
        ),
      })

/** `path` as one word to `sh`, whatever it holds. */
const shellWord = (path: string): string => `'${path.replaceAll("'", `'\\''`)}'`

/**
 * The hook that holds a Bash command while setup runs: it reads the status file's first
 * line once a second while it says `running`, then lets the command through — or, on
 * `failed`, prints the lines after it and exits 2, which is Claude Code refusing the call
 * and showing the model what was printed. A missing file lets every command through.
 */
export const claudeSetupHold = (statusFile: string): string => {
  const file = shellWord(statusFile)
  const first = `"$(head -n 1 ${file} 2>/dev/null)"`
  return `while [ ${first} = running ]; do sleep 1; done; if [ ${first} = failed ]; then tail -n +2 ${file} >&2; exit 2; fi`
}

/**
 * The hook that holds a call until a new sandbox's checkout is there: it reads the status
 * file's first line once a second until it says `passed` — a missing file included — then
 * lets the call through. A call that waited is told so: `waited` as `additionalContext`,
 * with the seconds it waited where `WAITED_SECONDS` stands. On `failed` it prints the lines
 * after it and exits 2, refusing the call with what was printed. The call itself is never
 * rewritten.
 */
export const claudeSeedHold = (statusFile: string, waited: string): string => {
  const file = shellWord(statusFile)
  const told = JSON.stringify({
    hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: waited },
  })
  const at = told.indexOf(WAITED_SECONDS)
  // The seconds are digits, so they go between the two halves with nothing escaped.
  const said =
    at === -1
      ? `printf '%s\\n' ${shellWord(told)}`
      : `printf '%s%s%s\\n' ${shellWord(told.slice(0, at))} "$(($(date +%s) - s))" ${shellWord(told.slice(at + WAITED_SECONDS.length))}`
  return [
    `s=$(date +%s); w=`,
    `while :; do l="$(head -n 1 ${file} 2>/dev/null)"; [ "$l" = passed ] && break; if [ "$l" = failed ]; then tail -n +2 ${file} >&2; exit 2; fi; w=1; sleep 1; done`,
    `[ -z "$w" ] || ${said}`,
  ].join("; ")
}

/** One hook entry's command, waiting as long as `timeout` says. */
const hook = (command: string, timeout: number) => ({ type: "command", command, timeout })

/**
 * `hook` for a command that carries the seed gate. **Claude Code lets a call through where
 * its hook times out, unless `onFailure` says `block`** — and a call let through there runs
 * in a checkout with no repository. A CLI that does not know the key ignores it.
 */
const seedHook = (command: string, timeout: number) => ({
  ...hook(command, timeout),
  onFailure: "block",
})

/**
 * The hooks that hold a call while the checkout is not ready: the seed gate on every call
 * that reads or writes the checkout, and on `Bash` the seed gate and then the setup gate in
 * one command — Claude Code runs a call's hooks at once, and setup's status file says
 * nothing until the checkout it is in exists. Each waits as long as the longest gate says,
 * because Claude Code's own default for a hook is a minute and an install runs longer.
 *
 * **The gate does not hold everything a turn runs**, so nothing may read a held turn as one
 * that wrote nothing — `droppedAtLastCommit` in the workflow's `kept-work.ts` lists what
 * gets past it.
 */
const gateHooks = (setup: SetupGate | undefined, seed: SeedGate | undefined) => {
  const seedHold = seed === undefined ? undefined : claudeSeedHold(seed.statusFile, seed.waited)
  const setupHold = setup === undefined ? undefined : claudeSetupHold(setup.statusFile)
  const bash = [seedHold, setupHold].filter((hold) => hold !== undefined)
  return [
    ...(bash.length === 0
      ? []
      : [
          {
            matcher: "Bash",
            hooks: [
              (seed === undefined ? hook : seedHook)(
                bash.length === 1 ? bash.join("") : bash.map((hold) => `{ ${hold}; }`).join("; "),
                (setup?.waitSeconds ?? 0) + (seed?.waitSeconds ?? 0),
              ),
            ],
          },
        ]),
    ...(seed === undefined || seedHold === undefined
      ? []
      : [{ matcher: SEED_HELD_TOOLS, hooks: [seedHook(seedHold, seed.waitSeconds)] }]),
  ]
}

/**
 * The seed gate on a shell command a skill runs as it loads, which is no tool call and so
 * reaches no `PreToolUse` hook. It holds the command rather than the `Skill` call, so a skill
 * that runs none loads at once. The hold's output names `PreToolUse`, which Claude Code takes
 * on this event too.
 */
const skillHooks = (seed: SeedGate) => [
  {
    matcher: "Bash|PowerShell",
    hooks: [seedHook(claudeSeedHold(seed.statusFile, seed.waited), seed.waitSeconds)],
  },
]

/**
 * The calls besides `Bash` that act in the checkout, as a hook matcher. `Monitor` is held by
 * the `Bash` matcher. `LSP` starts a language server there and `CronCreate` writes a lock
 * file, so each acts in the checkout though neither edits it.
 */
const SEED_HELD_TOOLS = "Read|Write|Edit|MultiEdit|NotebookEdit|Glob|Grep|PowerShell|LSP|CronCreate"

/** The calls that can change the checkout, as a hook matcher. */
const CHANGING_TOOLS = "Bash|Edit|MultiEdit|Write|NotebookEdit"

/**
 * The hook that snapshots the checkout `cwd` around a call into `dir`, which the engine
 * removes when the turn ends, and logs it there: the CLI's own description of the call
 * goes in a file of its own, and a line — `before` or `after`, that file's name, and the
 * snapshot's tree or `-` — is appended to `dir/log`.
 *
 * - **The hook before a call logs `opened` first, before its snapshot starts.** That line
 *   opens the call's window. A scan takes time, and another call can write while it runs,
 *   so a window opened only once the tree is written would miss that overlap. The hook
 *   after a call needs no such line: logging its end late only widens the window.
 * - **The snapshot is a git tree built from a throwaway index**, a copy of the
 *   checkout's own so that only files changed since are hashed. `GIT_OBJECT_DIRECTORY`
 *   puts every object it writes in `dir/objects`, which borrows the repository's store as
 *   an alternate and writes nothing to it.
 * - **It always exits 0 and prints nothing.** A hook that fails or blocks fails or blocks
 *   the call, and what one prints reaches the model.
 */
export const claudeSnapshotHook = (dir: string, cwd: string, at: "before" | "after"): string => {
  const env = `GIT_INDEX_FILE="$i" GIT_OBJECT_DIRECTORY="$o"`
  const store = `printf '%s/objects\\n' "$(git rev-parse --path-format=absolute --git-common-dir)" > "$o/info/a.$$" && mv "$o/info/a.$$" "$o/info/alternates"`
  const snapshot = [
    `cd ${shellWord(cwd)} && mkdir -p "$o/info" && { [ -s "$o/info/alternates" ] || { ${store}; }; }`,
    // A checkout with no index yet hashes every file instead.
    `{ cp "$(git rev-parse --path-format=absolute --git-path index)" "$i" || :; }`,
    `${env} git add -A && ${env} git write-tree`,
  ].join(" && { ")
  return [
    `{ d=${shellWord(dir)}; o="$d/objects"; i="$d/index.$$"`,
    // Logged whether or not the snapshot is taken: the line is the call's window.
    `f=$(mktemp "$d/${at}.XXXXXX") && cat > "$f" && {${at === "before" ? ` printf 'opened %s -\\n' "\${f##*/}" >> "$d/log";` : ""} t=$(${snapshot}; }; }); rm -f "$i"`,
    `printf '%s %s %s\\n' ${at} "\${f##*/}" "\${t:--}" >> "$d/log"; }; } >/dev/null 2>&1; exit 0`,
  ].join("; ")
}
/** A hook entry running `command` on every call that can change the checkout. */
const snapshotHook = (command: string) => ({
  matcher: CHANGING_TOOLS,
  hooks: [{ type: "command", command }],
})

/**
 * The `--settings` file for a turn: the gates' hooks while setup or a seed runs beside it,
 * and the snapshot hooks before and after every call that can change the checkout where
 * `snapshots` names their directory. `undefined` where the turn needs none of them.
 */
export const claudeSettings = (parts: SettingsParts): string | undefined => {
  const { gate, seed, snapshots } = parts
  if (gate === undefined && seed === undefined && snapshots === undefined) return undefined
  const around = (at: "before" | "after") =>
    snapshots === undefined
      ? []
      : [snapshotHook(claudeSnapshotHook(snapshots.dir, snapshots.cwd, at))]
  return JSON.stringify({
    hooks: {
      PreToolUse: [...gateHooks(gate, seed), ...around("before")],
      ...(seed === undefined ? {} : { PreSkillShellCommand: skillHooks(seed) }),
      ...(snapshots === undefined ? {} : { PostToolUse: around("after") }),
    },
  })
}

/**
 * Deliberately absent: `--setting-sources` and any output-style flag. A worker turn runs
 * under whatever Claude Code's own settings resolution produces for `cwd` — the user's
 * `~/.claude/`, the repository's `.claude/settings.json`, its git-ignored
 * `settings.local.json`. Orkestra inherits that rather than pinning one: a style pinned
 * here would be a second channel restating the house rules that already travel on
 * `--append-system-prompt`, and it would override the project's own choice for a
 * repository driven with `--dir`. What a project wants every worker turn to run under goes
 * in its tracked `.claude/settings.json`.
 *
 * **`--settings` names the file `claudeSettings` wrote**, and adds hooks to what those
 * sources hold without replacing any of them. Orkestra never writes the person's or the
 * repository's settings.
 */
export const claudeArgv = (
  req: SessionRequest,
  readOnlyTools: readonly string[],
  mcpConfigPath: string | undefined,
  settingsPath?: string,
): readonly string[] => [
  "--print",
  "--verbose",
  "--output-format",
  "stream-json",
  // Streaming input: the prompt arrives as a JSON user message on a held-open
  // stdin (see `claudePromptLine`), so the turn ends at its own result frame and
  // background work the agent left running is not torn down at stdin EOF.
  "--input-format",
  "stream-json",
  // Each user message is printed back as the model receives it, which is the only
  // report of when a message steered into the turn was read — it lags the write by a
  // whole tool call. The prompt is echoed too; the harness tells the two apart.
  "--replay-user-messages",
  "--model",
  req.model,
  // Nothing resolved means no flag, and the CLI's own default. Never checked here:
  // claude warns on stderr for a level it does not know and runs anyway at exit 0,
  // so the load-time check in the library is the only guard there is.
  ...(req.effort === undefined ? [] : ["--effort", req.effort]),
  // Without this claude denies Write/Edit and still exits "success".
  // Never omit it, never default it.
  "--permission-mode",
  PERMISSION_FLAG[req.permission],
  // Resume reuses the id; a fresh session claims it. Either way the id is ours,
  // which is what makes `claude --resume <id>` work for a human afterwards.
  // The id must be a UUID: claude rejects anything else outright.
  ...(req.resumeFrom === undefined
    ? ["--session-id", req.sessionId]
    : ["--resume", req.resumeFrom]),
  // Persists across resumes because it is the session's system prompt, not a
  // turn's input — which is why the always-true rules go here and not in the
  // prompt body. Both halves of the brief, every turn: the flag is the session's,
  // so there is nothing a resume would be repeating.
  ...(req.brief === undefined
    ? []
    : ["--append-system-prompt", `${req.brief.core}\n\n${req.brief.contract}`]),
  // The file `claudeMcpConfigFile` wrote. Added to the servers the CLI's own settings
  // name: `--strict-mcp-config` is never passed, so the repository's and the person's
  // servers are still dialed.
  ...(mcpConfigPath === undefined ? [] : ["--mcp-config", mcpConfigPath]),
  ...(settingsPath === undefined ? [] : ["--settings", settingsPath]),
  // Last by habit rather than by necessity: --disallowedTools is variadic
  // (<tools...>), and under streaming input there is no positional argument for
  // it to swallow — the prompt travels as a stdin line.
  ...(req.toolAccess === "write" ? [] : ["--disallowedTools", ...readOnlyTools]),
]

/**
 * The line a prompt travels as under `--input-format stream-json`: claude's own
 * user-message frame, one JSON object per line. A message steered into the running
 * turn is the same frame, read at the model's next tool boundary.
 *
 * **Each picture is an image block of its own, ahead of the text**, carrying its bytes
 * rather than its path: the session file keeps the block, so `claude --resume` still
 * holds the picture once the checkout it came from is gone. The echo the harness pairs a
 * steered message by reads the text blocks alone, so the pictures do not move it.
 */
export const claudePromptLine = (prompt: string, images: readonly PromptImage[] = []): string =>
  JSON.stringify({
    type: "user",
    message: {
      role: "user",
      content: [
        ...images.map((image) => ({
          type: "image",
          source: { type: "base64", media_type: image.mediaType, data: image.data },
        })),
        { type: "text", text: prompt },
      ],
    },
  })

/**
 * The control line that stops one named background task — measured at 6 ms to a
 * `control_response` acknowledgement, then an empty level and a `stopped`
 * notification for the task. A frame on the open pipe, not a model turn, so
 * writing it spends nothing.
 */
export const claudeStopTaskLine = (taskId: string, requestId: string): string =>
  JSON.stringify({
    type: "control_request",
    request_id: requestId,
    request: { subtype: "stop_task", task_id: taskId },
  })

/**
 * What every `claude` spawn carries. `CLAUDE_CODE_MCP_APPS_HOST` is what makes the CLI
 * tell each MCP server it dials that views are understood; a server that checks for
 * that before offering a tool with a view offers none without it.
 * `CLAUDE_CODE_ARTIFACT` is there because the CLI turns its artifact tools off in every
 * headless run, which every turn is, unless that variable is set.
 */
export const CLAUDE_ENV: Readonly<Record<string, string>> = {
  CLAUDE_CODE_MCP_APPS_HOST: "1",
  CLAUDE_CODE_ARTIFACT: "1",
}

const controlRequest = (requestId: string, request: Record<string, unknown>): string =>
  JSON.stringify({ type: "control_request", request_id: requestId, request })

/** The id an MCP request travels under, and what `claudeMcpReply` reads the count back off. */
export const CLAUDE_MCP_ID = "ork-mcp-"

/**
 * One MCP request as a control line: the tool list is `mcp_status`, a resource is
 * `mcp_read_resource`, and a call is `mcp_call` under the tool's qualified name. Each
 * is answered by a `control_response` carrying the same id, with no model turn — while
 * a tool call of the turn is running as much as with no turn at all, and under every
 * permission mode.
 */
export const claudeMcpRequest = (request: McpRequest, n: number): string => {
  const id = `${CLAUDE_MCP_ID}${n}`
  switch (request._tag) {
    case "ListTools":
      return controlRequest(id, { subtype: "mcp_status" })
    case "ReadResource":
      return controlRequest(id, {
        subtype: "mcp_read_resource",
        serverName: request.server,
        uri: request.uri,
      })
    case "CallTool":
      return controlRequest(id, {
        subtype: "mcp_call",
        tool: request.callName,
        arguments: request.arguments,
      })
  }
}

const ATTENDING = "ork-attend"

/**
 * The opening of a `claude` that holds no turn: one `initialize` control request, and
 * ready once it is answered. No user message is ever written, so the model never runs.
 */
export const claudeAttending = (): Dialogue => {
  let ready = false
  return {
    opening: controlRequest(ATTENDING, { subtype: "initialize" }),
    replyTo: (line) => {
      // The answer names the request, and nothing else on this pipe does.
      if (line.includes(`"${ATTENDING}"`) && line.includes('"control_response"')) ready = true
      return []
    },
    steer: () => [],
    settled: () => ready,
  }
}

/**
 * Where Claude Code files a session run in `cwd`, under its home: a directory under
 * `.claude/projects/` named for the absolute `cwd` with every character that is not a
 * letter or a digit written as `-`, and the session's id as the file.
 */
export const claudeSessionFile = (cwd: string, sessionId: SessionId): string =>
  `.claude/projects/${cwd.replaceAll(/[^A-Za-z0-9]/gu, "-")}/${sessionId}.jsonl`

/** What a person runs to pick a session up: `claude --resume <id>`, in the session's `cwd`. */
export const claudeResumeLine = (sessionId: SessionId): string => `claude --resume ${sessionId}`
