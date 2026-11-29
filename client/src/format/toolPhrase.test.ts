/** Tier 1: how a run of calls names itself. */

import { describe, expect, it } from "vitest"
import type { ToolEntryDto } from "../api/types"
import { makeTool } from "../fixtures"
import { labelsCalls, phraseForRun, phraseForRunning } from "./toolPhrase"

const KINDS: readonly ToolEntryDto["kind"][] = [
  "Bash",
  "Read",
  "Edit",
  "Write",
  "Grep",
  "Glob",
  "WebSearch",
  "WebFetch",
  "Todo",
  "Task",
  "Mcp",
  "Other",
]

/** `n` calls of one kind, which is what a run of them arrives as. */
const run = (kind: ToolEntryDto["kind"], n: number): readonly ToolEntryDto["kind"][] =>
  Array.from({ length: n }, () => kind)

const tools = (kinds: readonly ToolEntryDto["kind"][]): readonly ToolEntryDto[] =>
  kinds.map((kind) => makeTool({ name: kind, kind }))

/** A Claude shell call: the command in `command` when the agent described it. */
const claude = (command: string): ToolEntryDto =>
  makeTool({ name: "Bash", kind: "Bash", detail: "Look around", command })

/** A Claude shell call the agent did not describe: the command is the `detail`. */
const bare = (command: string): ToolEntryDto =>
  makeTool({ name: "Bash", kind: "Bash", detail: command })

/** A Codex shell call: the wrapped command in `detail`. */
const codex = (command: string): ToolEntryDto =>
  makeTool({ name: "commandExecution", kind: "Bash", detail: `/bin/zsh -lc '${command}'` })

describe("phraseForRun", () => {
  it("names a run of shell calls by what they did, in the order the agent first did it", () => {
    const calls = [
      claude("cat src/a.ts"),
      codex("rg -n x src"),
      claude("sed -n 1,40p src/b.ts"),
      codex('sed -i "" s/a/b/ src/a.ts'),
    ]
    expect(phraseForRun(calls)).toBe("Read, searched x, and edited a.ts")
  })

  it("names every effect of a call that did several things", () => {
    expect(phraseForRun([claude("git mv a.ts b.ts && rm c.ts")])).toBe(
      "Moved a.ts, and deleted c.ts",
    )
    expect(phraseForRun([codex("mv a.ts b.ts; some-cli run")])).toBe("Moved a.ts, and ran commands")
    expect(phraseForRun([claude("sed -i '' s/a/b/ f.ts && grep -n b f.ts")])).toBe("Edited f.ts")
    expect(phraseForRun([codex("grep x f | head")])).toBe("Searched x")
  })

  it("classifies the run's shell calls together, so scratch and undone edits drop", () => {
    const probe = [
      claude("cat > spec/zz_probe_spec.rb <<EOF\nit {}\nEOF"),
      makeTool({ name: "Read", kind: "Read", detail: "spec/zz_probe_spec.rb" }),
      codex("bundle exec rspec spec/zz_probe_spec.rb"),
      claude("rm spec/zz_probe_spec.rb"),
    ]
    expect(phraseForRun(probe)).toBe(
      "Ran commands, read zz_probe_spec.rb, and tested zz_probe_spec.rb",
    )
    const undone = [
      claude("sed -i '' s/a/b/ src/a.ts"),
      claude("pnpm test"),
      codex("git checkout -- src/a.ts"),
    ]
    expect(phraseForRun(undone)).toBe("Ran commands, and tested")
  })

  it("says an agent that only slept waited", () => {
    expect(phraseForRun([claude("sleep 200"), codex("until test -f done; do sleep 5; done")])).toBe(
      "Waited",
    )
  })

  it("reads a Claude call with no description from its detail", () => {
    expect(phraseForRun([makeTool({ name: "Bash", kind: "Bash", detail: "ls -la" })])).toBe(
      "Listed",
    )
  })

  it("falls back to `ran commands` for a shell call it cannot name", () => {
    expect(phraseForRun([claude("widgetctl render x"), codex("git fetch")])).toBe("Ran commands")
  })

  it("merges a shell verb with the dedicated tool that does the same thing", () => {
    expect(phraseForRun([claude("cat a.ts"), ...tools(["Read"])])).toBe("Read")
    expect(phraseForRun([...tools(["Grep", "Glob"]), codex("rg x")])).toBe("Searched")
  })

  it("never counts calls, only the known subjects behind them", () => {
    for (const kind of KINDS) expect(phraseForRun(tools(run(kind, 3)))).not.toMatch(/\d/)
    // Not one of `a b c` names a file, so `read` says nothing about how many.
    expect(phraseForRun([claude("cat a b c"), claude("pnpm test 2>&1 | tail -3")])).toBe(
      "Read, and tested",
    )
  })

  it("has a phrase for every kind the wire can send", () => {
    for (const kind of KINDS) expect(phraseForRun(tools([kind]))).toMatch(/^[A-Z][a-z ]+$/)
  })

  it("joins two phrases into one sentence, lowering the second so it reads as one", () => {
    expect(phraseForRun(tools(["Read", "Read", "Bash"]))).toBe("Read, and ran commands")
  })

  it("says each phrase once, wherever its calls fell", () => {
    expect(phraseForRun(tools(["Bash", "Read", "Bash", "Edit", "Read"]))).toBe(
      "Ran commands, read, and edited",
    )
  })

  it("says `called tools` once for MCP calls and unclassified ones together", () => {
    expect(phraseForRun(tools(["Read", "Mcp", "Other", "Mcp"]))).toBe("Read, and called tools")
  })

  it("says nothing about a run with no calls in it", () => {
    expect(phraseForRun([])).toBe("")
  })
})

/** A dedicated tool's call, naming its one value as the provider sends it. */
const tool = (kind: ToolEntryDto["kind"], detail: string): ToolEntryDto =>
  makeTool({ name: kind, kind, detail })

/**
 * An MCP call as both normalizers write one: a call to `mcp__linear__get_issue` arrives as
 * `mcp_tool_call`, kind `Mcp`, with `linear/get_issue` for the detail.
 */
const mcpCall = (detail: string): ToolEntryDto =>
  makeTool({ name: "mcp_tool_call", kind: "Mcp", detail })

/** An inline Python edit of `path`, which is how agents in the snapshot edit a file. */
const pyEdit = (path: string): string =>
  `python3 - <<'EOF'\np='${path}'\ns=open(p).read()\nopen(p,'w').write(s.replace('a','b'))\nEOF`

/**
 * Real runs from the research snapshot, beside the row the chosen design draws for each.
 * The commands are shortened; the verbs and subjects in them are the ones the runs had.
 */
const RUNS: readonly (readonly [row: string, calls: readonly ToolEntryDto[]])[] = [
  [
    'Searched "fmt +2',
    [
      claude(
        `grep -n '"fmt\\|"fmt:check\\|"docs:check' package.json; ls .oxfmtrc*; cat .prettierignore`,
      ),
    ],
  ],
  ["Edited redact.ts", [claude(pyEdit("src/app/redact.ts"))]],
  [
    "Wrote worktrees.md +2",
    [
      tool("Write", "/repo/docs/worktrees.md"),
      tool("Write", "/repo/docs/orkestra-md.md"),
      tool("Write", "/repo/docs/composition-md.md"),
    ],
  ],
  [
    "Searched report +2, and read TrakControls.tsx +3",
    [
      claude(
        'grep -rn -i "report" client/src -l; grep -rn "OverflowMenu\\|MenuItem" client/src/features/trak-detail/*.tsx; wc -l client/src/features/trak-detail/TrakHeader.tsx',
      ),
      claude(
        "cd client/src && cat features/trak-detail/TrakControls.tsx features/trak-detail/TrakHeader.tsx components/Sheet.tsx; sed -n 1,60p features/goal/GoalMenu.tsx",
      ),
    ],
  ],
  [
    "Edited git-cli.ts +1, and wrote project-files.ts",
    [
      claude(pyEdit("src/vcs/adapters/git-cli.ts")),
      claude(pyEdit("src/workflow/ports/project-files.ts")),
      tool("Write", "/repo/src/app/project-files.ts"),
    ],
  ],
  [
    "Searched, edited report.test.ts, and tested report.test.ts",
    [
      claude(
        `sed -n 1,40p src/app/report.test.ts; grep -n "^describe\\|^  it(" src/app/report.test.ts`,
      ),
      claude(`${pyEdit("src/app/report.test.ts")}\npnpm vitest run src/app/report.test.ts`),
    ],
  ],
  [
    "Formatted, and checked fmt:check +2",
    [
      claude(
        `pnpm exec oxfmt $(git status --porcelain | awk '{print $2}'); cat package.json | grep -n '"lint\\|"check'`,
      ),
      claude("pnpm fmt:check | tail -5; pnpm check | tail -5; pnpm lint | tail -40"),
    ],
  ],
  [
    "Edited committed-config.test.ts, checked, and tested committed-config.test.ts",
    [
      claude(
        `${pyEdit("test/e2e/committed-config.test.ts")}\npnpm check; pnpm vitest run test/e2e/committed-config.test.ts`,
      ),
    ],
  ],
  [
    "Edited, took screenshots of own-surface, and read own-surface.failed.png",
    [
      claude(
        `f=.atelier/2026-11/trak-report/v1/own-surface.tsx; python3 - "$f" <<'EOF'\nimport sys\np=sys.argv[1]\ns=open(p).read()\nopen(p,'w').write(s)\nEOF\natelier shot trak-report/own-surface`,
      ),
      tool("Read", "/repo/.atelier/2026-11/trak-report/v1/.shots/own-surface.failed.png"),
    ],
  ],
  [
    "Searched CreateTrakRequestDto =, and called /api/traks/sim-at-gate/… +1",
    [
      claude('grep -n "CreateTrakRequestDto = " -A15 shared/src/dto/*.ts'),
      codex(
        "curl -s 127.0.0.1:27053/api/traks/sim-at-gate/report; curl -s 127.0.0.1:27053/api/traks/sim-at-gate",
      ),
    ],
  ],
  [
    "Reviewed 657001a..HEAD, read, and searched cache\\b +4",
    [
      claude("git diff --stat 657001a..HEAD; sed -n 80,200p .claude/skills/writing-docs/SKILL.md"),
      claude(
        'git diff 657001a..HEAD -- shared/src/dto/host-engine.ts; grep -rn -i "cache\\b\\|cache checkout\\|reload\\|start directory\\|started in" references/',
      ),
    ],
  ],
]

describe("phraseForRun, with what the calls acted on", () => {
  it.each(RUNS)("reads %j", (row, calls) => {
    expect(phraseForRun(calls)).toBe(row)
  })

  it("names the one subject of a shell call and of the dedicated tool alike", () => {
    expect(phraseForRun([claude("cat client/src/format/toolPhrase.ts")])).toBe("Read toolPhrase.ts")
    expect(phraseForRun([tool("Read", "/repo/client/src/format/toolPhrase.ts")])).toBe(
      "Read toolPhrase.ts",
    )
    expect(phraseForRun([codex("rg -n loadTemplates src")])).toBe("Searched loadTemplates")
    expect(phraseForRun([tool("Grep", "loadTemplates")])).toBe("Searched loadTemplates")
    expect(phraseForRun([claude("sed -i '' s/a/b/ src/toolPhrase.ts")])).toBe(
      "Edited toolPhrase.ts",
    )
    expect(phraseForRun([tool("Edit", "/repo/src/toolPhrase.ts")])).toBe("Edited toolPhrase.ts")
  })
})

describe("phraseForRun, counting what the calls acted on", () => {
  it("counts three edited files, under Claude and under Codex", () => {
    const claudeEdits = ["a.ts", "b.ts", "c.ts"].map((name) => tool("Edit", `/repo/src/${name}`))
    expect(phraseForRun(claudeEdits)).toBe("Edited a.ts +2")
    const codexEdit = makeTool({
      name: "fileChange",
      kind: "Edit",
      detail: "/repo/src/a.ts",
      paths: ["/repo/src/a.ts", "/repo/src/b.ts", "/repo/src/c.ts"],
    })
    expect(phraseForRun([codexEdit])).toBe("Edited a.ts +2")
  })

  it("says the bare verb where any path behind it is a glob, a variable or a directory", () => {
    expect(
      phraseForRun([tool("Edit", "/repo/src/a.ts"), claude("sed -i '' s/a/b/ src/*.ts")]),
    ).toBe("Edited")
    expect(phraseForRun([claude("cat a.ts; cat $F")])).toBe("Read")
    expect(phraseForRun([claude("rm -rf src/old"), claude("rm src/a.ts")])).toBe("Deleted")
  })

  it("says the bare verb where a variable sits beside named files, never a count of the rest", () => {
    expect(phraseForRun([claude("rm $f src/a.ts src/b.ts")])).toBe("Deleted")
    expect(phraseForRun([claude("git rm $f src/a.ts")])).toBe("Deleted")
    expect(phraseForRun([claude(`sed -i 's/a/b/' "$FILE" src/a.ts`)])).toBe("Edited")
    expect(phraseForRun([claude("cat $F src/a.ts")])).toBe("Read")
    expect(phraseForRun([claude("git mv $f src/a.ts src/b/")])).toBe("Moved")
    expect(phraseForRun([claude("touch src/a.ts ${OUT}/b.ts")])).toBe("Wrote")
  })

  it("leaves known scratch out of the count, and only that", () => {
    expect(phraseForRun([claude("rm /tmp/x src/a.ts")])).toBe("Deleted a.ts")
    expect(phraseForRun([claude("rm -f .experiments/probe.ts src/a.ts src/b.ts")])).toBe(
      "Deleted a.ts +1",
    )
  })

  it("says the bare verb for a Codex change with an unnamed path", () => {
    expect(phraseForRun([makeTool({ name: "fileChange", kind: "Edit" })])).toBe("Edited")
  })

  it("counts one file once, however a call spelled it", () => {
    const calls = [tool("Edit", "/repo/src/a.ts"), claude("sed -i '' s/a/b/ src/a.ts")]
    expect(phraseForRun(calls)).toBe("Edited a.ts")
  })

  it("caps a long pattern at 24 characters, the ellipsis included", () => {
    expect(phraseForRun([tool("Grep", "averyveryverylongpatternthatgoeson|b")])).toBe(
      "Searched averyveryverylongpatter… +1",
    )
  })

  it("passes a detail down from a strong verb with none to the next one that has it", () => {
    const calls = [
      claude("git commit -qm x"),
      claude("pnpm vitest run src/a.test.ts"),
      claude("pnpm lint"),
    ]
    expect(phraseForRun(calls)).toBe("Committed, tested a.test.ts, and checked lint")
  })
})

describe("phraseForRun, on MCP calls", () => {
  it("names the server an MCP call went to, and counts the servers rather than the calls", () => {
    expect(phraseForRun([mcpCall("linear/get_issue"), mcpCall("linear/list_comments")])).toBe(
      "Called linear",
    )
    expect(
      phraseForRun([mcpCall("orkestra-trak/read_artifact"), mcpCall("linear/get_issue")]),
    ).toBe("Called orkestra-trak +1")
    expect(phraseForRun([mcpCall("plugin_figma_figma/get_design_context")])).toBe(
      "Called plugin_figma_figma",
    )
  })

  it("reads the server out of a raw `mcp__<server>__<tool>` name no normalizer mapped", () => {
    const raw = makeTool({ name: "mcp__claude_ai_Slack__slack_read_thread", kind: "Other" })
    expect(phraseForRun([raw])).toBe("Called claude_ai_Slack")
  })

  it("ranks an MCP call just below called endpoints, above listed and read", () => {
    const calls = [
      tool("Read", "/repo/src/a.ts"),
      mcpCall("linear/get_issue"),
      claude("sed -i '' s/a/b/ src/a.ts"),
      codex("curl -s localhost:3000/api/health"),
    ]
    expect(phraseForRun(calls)).toBe(
      "Read, called MCP servers, edited a.ts, and called /api/health",
    )
    expect(phraseForRun(calls.slice(0, 2))).toBe("Read a.ts, and called linear")
    const looked = [codex("rg -n issue src"), ...calls.slice(1, 2)]
    expect(phraseForRun(looked)).toBe("Searched issue, and called linear")
  })

  it("keeps an MCP call with no server, and a tool beside it naming none, as `called tools`", () => {
    const serverless = mcpCall("get_issue")
    expect(phraseForRun([serverless, makeTool({ name: "Skill", kind: "Other" })])).toBe(
      "Called tools",
    )
    const named = mcpCall("linear/get_issue")
    expect(phraseForRun([named, makeTool({ name: "Skill", kind: "Other" })])).toBe(
      "Called linear, and called tools",
    )
  })

  it("says ToolSearch loaded tools rather than called them", () => {
    expect(
      phraseForRun([makeTool({ name: "ToolSearch", kind: "Other", detail: "select:Read" })]),
    ).toBe("Loaded tools")
  })
})

const call = (name: string, kind: ToolEntryDto["kind"]): ToolEntryDto => makeTool({ name, kind })

describe("phraseForRunning", () => {
  it("says what a running command is doing, with what it acts on", () => {
    expect(phraseForRunning(bare("rg -n phraseForRun client/src"))).toBe("Searching phraseForRun…")
    expect(phraseForRunning(bare("cat src/a.ts"))).toBe("Reading a.ts…")
    expect(phraseForRunning(codex("pnpm test src/a.test.ts"))).toBe("Testing a.test.ts…")
  })

  it("puts every verb of a call that did several things in the present", () => {
    expect(phraseForRunning(bare("git mv a.ts b.ts && rm c.ts"))).toBe(
      "Moving a.ts, and deleting c.ts…",
    )
    expect(phraseForRunning(bare("mv a.ts b.ts; some-cli run"))).toBe(
      "Moving a.ts, and running commands…",
    )
    expect(phraseForRunning(bare("sleep 30"))).toBe("Waiting…")
    expect(phraseForRunning(bare("ls -la"))).toBe("Listing…")
  })

  it("names nothing for a command no verb here can name", () => {
    expect(phraseForRunning(bare("widgetctl render x"))).toBeUndefined()
    expect(phraseForRunning(codex("git fetch"))).toBeUndefined()
  })
})

describe("labelsCalls", () => {
  it("leaves the names out where the head has already said which tool it was", () => {
    expect(labelsCalls([call("Read", "Read"), call("Read", "Read")])).toBe(false)
  })

  it("labels a run of two tools", () => {
    expect(labelsCalls([call("Read", "Read"), call("Bash", "Bash")])).toBe(true)
  })

  it("reads names rather than kinds, which is what separates two tools nothing classifies", () => {
    // `Skill` and `TaskStop` are both `Other`. A kind-based answer would draw two bare
    // arguments with nothing saying which tool made either.
    expect(labelsCalls([call("Skill", "Other"), call("TaskStop", "Other")])).toBe(true)
    // And it separates two of the same kind that are not the same tool.
    expect(labelsCalls([call("Edit", "Edit"), call("MultiEdit", "Edit")])).toBe(true)
  })

  it("labels a run of one tool when its phrase names nothing", () => {
    // `Called 3 times` is the one phrase with no tool in it, because `Other` is the
    // escape hatch rather than a word in the vocabulary.
    expect(labelsCalls([call("Skill", "Other"), call("Skill", "Other")])).toBe(true)
  })

  it("asks it of the built-in calls alone, since an MCP call carries its own mark", () => {
    const mcp = call("mcp_tool_call", "Mcp")
    expect(labelsCalls([call("Read", "Read"), call("Read", "Read"), mcp])).toBe(false)
    expect(labelsCalls([call("Read", "Read"), call("Bash", "Bash"), mcp, mcp])).toBe(true)
  })

  it("says nothing about a run with no calls in it", () => {
    expect(labelsCalls([])).toBe(false)
  })
})
