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

/** A Claude shell call the agent did not describe: the command is the `detail`. */
const bare = (command: string): ToolEntryDto =>
  makeTool({ name: "Bash", kind: "Bash", detail: command })

/** A Codex shell call: the wrapped command in `detail`. */
const codex = (command: string): ToolEntryDto =>
  makeTool({ name: "commandExecution", kind: "Bash", detail: `/bin/zsh -lc '${command}'` })

describe("phraseForRun", () => {
  it("names a run of shell calls by what they did, in the order the agent first did it", () => {
    const calls = [
      bare("cat src/a.ts"),
      codex("rg -n x src"),
      bare("sed -n 1,40p src/b.ts"),
      codex('sed -i "" s/a/b/ src/a.ts'),
    ]
    expect(phraseForRun(calls)).toBe("Read code, searched, and edited code")
  })

  it("names every effect of a call that did several things", () => {
    expect(phraseForRun([bare("git mv a.ts b.md && rm c.test.ts")])).toBe(
      "Moved code, and deleted a test",
    )
    expect(phraseForRun([codex("mv a.ts b.ts; some-cli run")])).toBe("Moved code, and ran commands")
    expect(phraseForRun([bare("sed -i '' s/a/b/ f.ts && grep -n b f.ts")])).toBe("Edited code")
    expect(phraseForRun([codex("grep x f | head")])).toBe("Searched")
  })

  it("classifies the run's shell calls together, so scratch and undone edits drop", () => {
    const probe = [
      bare("cat > spec/zz_probe_spec.rb <<EOF\nit {}\nEOF"),
      makeTool({ name: "Read", kind: "Read", detail: "spec/zz_probe_spec.rb" }),
      codex("bundle exec rspec spec/zz_probe_spec.rb"),
      bare("rm spec/zz_probe_spec.rb"),
    ]
    expect(phraseForRun(probe)).toBe("Ran commands, read a test, and tested")
    const undone = [
      bare("sed -i '' s/a/b/ src/a.ts"),
      bare("pnpm test"),
      codex("git checkout -- src/a.ts"),
    ]
    expect(phraseForRun(undone)).toBe("Ran commands, and tested")
  })

  it("says an agent that only slept waited", () => {
    expect(phraseForRun([bare("sleep 200"), codex("until test -f done; do sleep 5; done")])).toBe(
      "Waited",
    )
  })

  it("reads a Claude call with no description from its detail", () => {
    expect(phraseForRun([makeTool({ name: "Bash", kind: "Bash", detail: "ls -la" })])).toBe(
      "Listed",
    )
  })

  it("falls back to `ran commands` for a shell call it cannot name", () => {
    expect(phraseForRun([bare("widgetctl render x"), codex("git fetch")])).toBe("Ran commands")
  })

  it("merges a shell verb with the dedicated tool that does the same thing", () => {
    expect(phraseForRun([bare("cat a.ts"), ...tools(["Read"])])).toBe("Read")
    expect(phraseForRun([...tools(["Grep", "Glob"]), codex("rg x")])).toBe("Searched")
  })

  it("never counts calls, only the known subjects behind them", () => {
    for (const kind of KINDS) expect(phraseForRun(tools(run(kind, 3)))).not.toMatch(/\d/)
    // Not one of `a b c` names a file, so `read` says nothing about how many.
    expect(phraseForRun([bare("cat a b c"), bare("pnpm test 2>&1 | tail -3")])).toBe(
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
 * Real runs from the research snapshot, beside the row each draws: verbs and the kind of
 * thing touched, never a name, a pattern or a count. The commands are shortened; the verbs
 * and subjects in them are the ones the runs had.
 */
const RUNS: readonly (readonly [row: string, calls: readonly ToolEntryDto[]])[] = [
  [
    "Searched",
    [
      bare(
        `grep -n '"fmt\\|"fmt:check\\|"docs:check' package.json; ls .oxfmtrc*; cat .prettierignore`,
      ),
    ],
  ],
  ["Edited code", [bare(pyEdit("src/app/redact.ts"))]],
  [
    "Wrote docs",
    [
      tool("Write", "/repo/docs/worktrees.md"),
      tool("Write", "/repo/docs/orkestra-md.md"),
      tool("Write", "/repo/docs/composition-md.md"),
    ],
  ],
  [
    "Searched, and read components",
    [
      bare(
        'grep -rn -i "report" client/src -l; grep -rn "OverflowMenu\\|MenuItem" client/src/features/trak-detail/*.tsx; wc -l client/src/features/trak-detail/TrakHeader.tsx',
      ),
      bare(
        "cd client/src && cat features/trak-detail/TrakControls.tsx features/trak-detail/TrakHeader.tsx components/Sheet.tsx; sed -n 1,60p features/goal/GoalMenu.tsx",
      ),
    ],
  ],
  [
    "Edited code, and wrote code",
    [
      bare(pyEdit("src/vcs/adapters/git-cli.ts")),
      bare(pyEdit("src/workflow/ports/project-files.ts")),
      tool("Write", "/repo/src/app/project-files.ts"),
    ],
  ],
  [
    "Searched, edited a test, and tested",
    [
      bare(
        `sed -n 1,40p src/app/report.test.ts; grep -n "^describe\\|^  it(" src/app/report.test.ts`,
      ),
      bare(`${pyEdit("src/app/report.test.ts")}\npnpm vitest run src/app/report.test.ts`),
    ],
  ],
  [
    // Three check scripts are more names than a row says, so the verb is bare.
    "Formatted, and checked",
    [
      bare(
        `pnpm exec oxfmt $(git status --porcelain | awk '{print $2}'); cat package.json | grep -n '"lint\\|"check'`,
      ),
      bare("pnpm fmt:check | tail -5; pnpm check | tail -5; pnpm lint | tail -40"),
    ],
  ],
  [
    "Edited a test, ran check, and tested",
    [
      bare(
        `${pyEdit("test/e2e/committed-config.test.ts")}\npnpm check; pnpm vitest run test/e2e/committed-config.test.ts`,
      ),
    ],
  ],
  [
    "Edited, took screenshots, and read a screenshot",
    [
      bare(
        `f=.atelier/2026-11/trak-report/v1/own-surface.tsx; python3 - "$f" <<'EOF'\nimport sys\np=sys.argv[1]\ns=open(p).read()\nopen(p,'w').write(s)\nEOF\natelier shot trak-report/own-surface`,
      ),
      tool("Read", "/repo/.atelier/2026-11/trak-report/v1/.shots/own-surface.failed.png"),
    ],
  ],
  [
    "Searched, and called endpoints",
    [
      bare('grep -n "CreateTrakRequestDto = " -A15 shared/src/dto/*.ts'),
      codex(
        "curl -s 127.0.0.1:27053/api/traks/sim-at-gate/report; curl -s 127.0.0.1:27053/api/traks/sim-at-gate",
      ),
    ],
  ],
  [
    "Reviewed changes, read a skill, and searched",
    [
      bare("git diff --stat 657001a..HEAD; sed -n 80,200p .claude/skills/writing-docs/SKILL.md"),
      bare(
        'git diff 657001a..HEAD -- shared/src/dto/host-engine.ts; grep -rn -i "cache\\b\\|cache checkout\\|reload\\|start directory\\|started in" references/',
      ),
    ],
  ],
]

describe("phraseForRun, with the kind of thing the calls acted on", () => {
  it.each(RUNS)("reads %j", (row, calls) => {
    expect(phraseForRun(calls)).toBe(row)
  })

  it("names the kind of a shell call's file and of the dedicated tool's alike", () => {
    expect(phraseForRun([bare("cat client/src/format/toolPhrase.ts")])).toBe("Read code")
    expect(phraseForRun([tool("Read", "/repo/client/src/format/toolPhrase.ts")])).toBe("Read code")
    expect(phraseForRun([bare("sed -i '' s/a/b/ src/Row.tsx")])).toBe("Edited a component")
    expect(phraseForRun([tool("Edit", "/repo/src/Row.tsx")])).toBe("Edited a component")
  })

  it("never names a search's pattern", () => {
    expect(phraseForRun([codex("rg -n loadTemplates src")])).toBe("Searched")
    expect(phraseForRun([tool("Grep", "loadTemplates")])).toBe("Searched")
    expect(phraseForRun([tool("Glob", "**/*.test.ts")])).toBe("Searched")
  })

  it.each([
    ["/r/client/src/features/Row.tsx", "a component"],
    ["/r/src/app/runtime.ts", "code"],
    ["/r/src/app/runtime.test.ts", "a test"],
    ["/r/client/src/Row.test.tsx", "a test"],
    ["/r/test/support/fake.ts", "a test"],
    ["/r/pkg/handler_test.go", "a test"],
    ["/r/.agents/skills/house-style/SKILL.md", "a skill"],
    ["/r/docs/worktrees.md", "a doc"],
    ["/r/README.md", "a doc"],
    ["/r/package.json", "config"],
    ["/r/.orkestra/models.yaml", "config"],
    ["/r/.oxlintrc.json", "config"],
    ["/r/.atelier/proof/.shots/pulled-x.png", "a screenshot"],
    ["/r/.orkestra/.screenshots/pulled-desk-mid.png", "a screenshot"],
    ["/r/.atelier/proof/chip-x.tsx", "a proof"],
    ["/r/.experiments/pulled-shots.mjs", "a script"],
    ["/r/scripts/verify-light.sh", "a script"],
    ["/r/client/src/styles.css", "styles"],
  ])("says a read of %s read %s", (path, kind) => {
    expect(phraseForRun([tool("Read", path)])).toBe(`Read ${kind}`)
  })

  it("says the plural kind for several files of it, and two kinds at most", () => {
    const reads = (...names: readonly string[]): readonly ToolEntryDto[] =>
      names.map((name) => tool("Read", `/repo/${name}`))
    expect(phraseForRun(reads("a.tsx", "b.tsx"))).toBe("Read components")
    expect(phraseForRun(reads("a.ts", "a.test.ts", "b.test.ts"))).toBe("Read code and tests")
    expect(phraseForRun(reads("a.ts", "a.test.ts", "README.md"))).toBe("Read")
  })

  it("says the bare verb where any file has no kind", () => {
    expect(phraseForRun([tool("Read", "/repo/src/a.ts"), tool("Read", "/repo/notes.xyz")])).toBe(
      "Read",
    )
    expect(phraseForRun([tool("Read", "/repo/Makefile")])).toBe("Read")
  })

  it("says what at most three verbs acted on, the strongest first", () => {
    const calls = [
      tool("Read", "/repo/src/a.ts"),
      tool("Edit", "/repo/src/a.ts"),
      tool("Write", "/repo/docs/a.md"),
      bare("rm src/old.tsx"),
    ]
    expect(phraseForRun(calls)).toBe("Read, edited code, wrote a doc, and deleted a component")
  })
})

/** A Claude shell call the agent described: the description is the `detail`. */
const described = (description: string, command: string): ToolEntryDto =>
  makeTool({ name: "Bash", kind: "Bash", detail: description, command })

/** A screenshot an exercise step read back, by its absolute path as Claude sends it. */
const shot = (name: string): ToolEntryDto =>
  tool("Read", `/home/u/work/.worktrees/temporary-white-starfish/.orkestra/.screenshots/${name}`)

describe("phraseForRun, on a shell call the agent described", () => {
  // Verbatim from `temporary-white-starfish`'s exercise and pull-request steps.
  const locate = described(
    "Locate the Playwright package",
    "ls client/node_modules | grep -i play; ls client/node_modules/@playwright 2>/dev/null; readlink -f client/node_modules/.bin/playwright",
  )
  const confirm = described(
    "Confirm no tracked file changed",
    "git status --short; ls .orkestra/.screenshots/pulled-*",
  )

  it("says the description of one described call, never `Ran commands`", () => {
    expect(phraseForRun([locate])).toBe("Locate the Playwright package")
  })

  it("says the description even where the command reads clearly", () => {
    expect(phraseForRun([confirm])).toBe("Confirm no tracked file changed")
  })

  it("follows one description with the verbs of the run's other calls", () => {
    const calls = [
      shot("pulled-desk-mid.png"),
      shot("pulled-phone-mid.png"),
      confirm,
      mcpCall("orkestra-trak/stop_process"),
    ]
    expect(phraseForRun(calls)).toBe(
      "Confirm no tracked file changed, read screenshots, and called orkestra-trak",
    )
    const proof = described("Render phone proof locally to inspect", "atelier shot proof/x")
    expect(phraseForRun([proof, tool("Read", "/repo/.atelier/proof/.shots/x.png")])).toBe(
      "Render phone proof locally to inspect, and read a screenshot",
    )
  })

  it("says the newest of several descriptions, and `and more`", () => {
    const calls = [
      described(
        "Show branch diff stat and proofs",
        "git diff --stat main...HEAD; atelier proof; ls -R .atelier/proof 2>/dev/null | head -50",
      ),
      described(
        "Diff against main and read proofs",
        "git diff --stat main...HEAD; git log --oneline main..HEAD; head -60 .atelier/proof/pulled-temporary-white-starfish.tsx",
      ),
      described(
        "Publish both proof screenshots",
        "atelier shot proof/pulled-temporary-white-starfish --r2; atelier shot proof/pulledph-temporary-white-starfish --r2",
      ),
      shot("pulled-temporary-white-starfish.png"),
    ]
    expect(phraseForRun(calls)).toBe("Publish both proof screenshots, and more")
  })

  it("drops the description's full stop, and ignores a blank one", () => {
    expect(phraseForRun([described("Run the screenshot script.", "node a.mjs")])).toBe(
      "Run the screenshot script",
    )
    expect(phraseForRun([described("  ", "git status")])).toBe("Reviewed changes")
  })

  it("reads a Codex call, which carries no description, from its command", () => {
    expect(phraseForRun([codex("git status --short")])).toBe("Reviewed changes")
  })
})

describe("phraseForRun, on commands it once misread", () => {
  // Each verbatim from a real run, `$fork` and the worktree paths aside.
  it("does not read a bare `atelier proof` beside a review as `Wrote`", () => {
    const command = `git diff --stat "$(git merge-base "$fork" HEAD)"..HEAD; atelier proof; ls -R .atelier/proof 2>/dev/null | head -50`
    expect(phraseForRun([bare(command)])).toBe("Reviewed changes, and listed")
  })

  it("reads seeding a proof as writing a proof rather than the work", () => {
    const calls = [
      bare("atelier proof components/Chip.tsx --as chip-witty-jade-otter"),
      bare("atelier shot proof/chip-witty-jade-otter"),
      tool("Read", "/repo/.atelier/proof/.shots/chip-witty-jade-otter.png"),
    ]
    expect(phraseForRun(calls)).toBe("Wrote a proof, took screenshots, and read a screenshot")
  })

  it("reads running a scratch script as running a script, not deleting one", () => {
    const command = `rm client/.pulled-shots.tmp.mjs; W=$PWD; sed -i "s#from \\"playwright\\"#from \\"$W/client/node_modules/playwright/index.mjs\\"#" .experiments/pulled-shots.mjs; ls client/node_modules/playwright/index.mjs && timeout 200 node .experiments/pulled-shots.mjs http://127.0.0.1:28100/ /tmp/orkestra-sim-rYbqh0 $W/.orkestra/.screenshots 2>&1 | tail -30`
    expect(phraseForRun([bare(command)])).toBe("Ran a script")
  })

  it("reads a look at what git ignores as a review", () => {
    const command =
      "pwd; git log --oneline -3; git status --short | head; ls -a .atelier 2>&1 | head; git check-ignore -v .atelier/proof/x.tsx; git ls-files .atelier/proof | head"
    expect(phraseForRun([bare(command)])).toBe("Reviewed changes, and listed")
  })

  it("reads resolving a link as nothing beside the listing", () => {
    const command =
      "ls client/node_modules | grep -i play; ls client/node_modules/@playwright 2>/dev/null; readlink -f client/node_modules/.bin/playwright"
    expect(phraseForRun([bare(command)])).toBe("Listed")
  })
})

describe("phraseForRun, on what the calls acted on", () => {
  it("never counts edited files, under Claude and under Codex", () => {
    const claudeEdits = ["a.ts", "b.ts", "c.ts"].map((name) => tool("Edit", `/repo/src/${name}`))
    expect(phraseForRun(claudeEdits)).toBe("Edited code")
    const codexEdit = makeTool({
      name: "fileChange",
      kind: "Edit",
      detail: "/repo/src/a.ts",
      paths: ["/repo/src/a.ts", "/repo/src/b.ts", "/repo/src/c.ts"],
    })
    expect(phraseForRun([codexEdit])).toBe("Edited code")
  })

  it("says the bare verb where any path behind it is a glob, a variable or a directory", () => {
    expect(phraseForRun([tool("Edit", "/repo/src/a.ts"), bare("sed -i '' s/a/b/ src/*.ts")])).toBe(
      "Edited",
    )
    expect(phraseForRun([bare("cat a.ts; cat $F")])).toBe("Read")
    expect(phraseForRun([bare("rm -rf src/old"), bare("rm src/a.ts")])).toBe("Deleted")
  })

  it("says the bare verb where a variable sits beside named files, never a count of the rest", () => {
    expect(phraseForRun([bare("rm $f src/a.ts src/b.ts")])).toBe("Deleted")
    expect(phraseForRun([bare("git rm $f src/a.ts")])).toBe("Deleted")
    expect(phraseForRun([bare(`sed -i 's/a/b/' "$FILE" src/a.ts`)])).toBe("Edited")
    expect(phraseForRun([bare("cat $F src/a.ts")])).toBe("Read")
    expect(phraseForRun([bare("git mv $f src/a.ts src/b/")])).toBe("Moved")
    expect(phraseForRun([bare("touch src/a.ts ${OUT}/b.ts")])).toBe("Wrote")
  })

  it("leaves known scratch out of the kinds, and only that", () => {
    expect(phraseForRun([bare("rm /tmp/x.md src/a.ts")])).toBe("Deleted code")
    expect(phraseForRun([bare("rm -f .experiments/probe.md src/a.ts src/b.ts")])).toBe(
      "Deleted code",
    )
  })

  it("says the bare verb for a Codex change with an unnamed path", () => {
    expect(phraseForRun([makeTool({ name: "fileChange", kind: "Edit" })])).toBe("Edited")
  })

  it("counts one file once, however a call spelled it", () => {
    const calls = [tool("Edit", "/repo/src/Row.tsx"), bare("sed -i '' s/a/b/ src/Row.tsx")]
    expect(phraseForRun(calls)).toBe("Edited a component")
  })

  it("passes a detail down from a strong verb with none to the next one that has it", () => {
    const calls = [
      bare("git commit -qm x"),
      bare("pnpm vitest run src/a.test.ts"),
      bare("pnpm lint"),
    ]
    expect(phraseForRun(calls)).toBe("Committed, tested, and ran lint")
  })
})

describe("phraseForRun, on MCP calls", () => {
  it("names the servers an MCP call went to, two at most, and never counts them", () => {
    expect(phraseForRun([mcpCall("linear/get_issue"), mcpCall("linear/list_comments")])).toBe(
      "Called linear",
    )
    expect(
      phraseForRun([mcpCall("orkestra-trak/read_artifact"), mcpCall("linear/get_issue")]),
    ).toBe("Called orkestra-trak and linear")
    expect(phraseForRun([mcpCall("a/x"), mcpCall("b/x"), mcpCall("c/x")])).toBe(
      "Called MCP servers",
    )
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
      bare("sed -i '' s/a/b/ src/a.ts"),
      codex("curl -s localhost:3000/api/health"),
    ]
    expect(phraseForRun(calls)).toBe("Read code, called linear, edited code, and called endpoints")
    expect(phraseForRun(calls.slice(0, 2))).toBe("Read code, and called linear")
    const looked = [codex("rg -n issue src"), ...calls.slice(1, 2)]
    expect(phraseForRun(looked)).toBe("Searched, and called linear")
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
  it("says what a running command is doing, with the kind of thing it acts on", () => {
    expect(phraseForRunning(bare("rg -n phraseForRun client/src"))).toBe("Searching…")
    expect(phraseForRunning(bare("cat src/a.ts"))).toBe("Reading code…")
    expect(phraseForRunning(codex("pnpm test src/a.test.ts"))).toBe("Testing…")
    expect(phraseForRunning(bare("pnpm lint"))).toBe("Running lint…")
    expect(phraseForRunning(bare("node .experiments/shots.mjs"))).toBe("Running a script…")
  })

  it("puts every verb of a call that did several things in the present", () => {
    expect(phraseForRunning(bare("git mv a.ts b.ts && rm c.test.ts"))).toBe(
      "Moving code, and deleting a test…",
    )
    expect(phraseForRunning(bare("mv a.ts b.ts; some-cli run"))).toBe(
      "Moving code, and running commands…",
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
