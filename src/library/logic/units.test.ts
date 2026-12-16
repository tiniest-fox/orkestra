import { describe, expect, it } from "vitest"
import type { Job } from "../types/job.js"
import type { HostedProcess } from "../types/process.js"
import type { SandboxTool } from "../types/tool.js"
import { type UnitSources, unitProblems, unitsOf } from "./units.js"

const job = (name: string, over: Partial<Job> = {}): [string, Job] => [
  name,
  {
    name,
    description: "d",
    triggers: [],
    warm: true,
    priority: false,
    needs: [],
    timeoutSeconds: 60,
    path: `/r/${name}.sh`,
    ...over,
  },
]
const proc = (name: string, over: Partial<HostedProcess> = {}): [string, HostedProcess] => [
  name,
  {
    name,
    description: "d",
    page: false,
    readySeconds: 5,
    needs: [],
    triggers: [],
    warm: false,
    priority: false,
    path: `/r/${name}.sh`,
    ...over,
  },
]
const tool = (name: string, over: Partial<SandboxTool> = {}): [string, SandboxTool] => [
  name,
  {
    name,
    description: "d",
    version: "1",
    triggers: [name],
    warm: false,
    priority: false,
    needs: [],
    path: `/r/${name}.sh`,
    ...over,
  },
]

const sources = (over: Partial<UnitSources>): UnitSources => ({
  jobs: new Map(),
  processes: new Map(),
  tools: new Map(),
  ...over,
})

/** Each problem's path and reason, one a line, or `ok`. */
const rules = (src: UnitSources, unparsed?: ReadonlySet<string>): string =>
  unitProblems(src, () => undefined, unparsed)
    .map((e) => e.message)
    .join("\n") || "ok"

describe("units across jobs, processes and tools", () => {
  it("lets a job need a process, and a process need a job", () => {
    expect(
      rules(
        sources({
          jobs: new Map([job("db-prepare", { needs: ["db"] }), job("gems")]),
          processes: new Map([proc("db", { needs: ["gems"] })]),
        }),
      ),
    ).toBe("ok")
  })

  it("refuses a name two kinds share", () => {
    expect(
      rules(sources({ jobs: new Map([job("db")]), processes: new Map([proc("db")]) })),
    ).toContain("also declared as a job")
  })

  it("lets a job, a process and a tool list the same trigger", () => {
    expect(
      rules(
        sources({
          jobs: new Map([job("databases", { triggers: ["rake"] })]),
          processes: new Map([proc("redis", { triggers: ["rake"] })]),
          tools: new Map([tool("ruby", { triggers: ["ruby", "rake"] })]),
        }),
      ),
    ).toBe("ok")
  })

  it("refuses a trigger two tools list, naming both files", () => {
    expect(
      rules(
        sources({
          tools: new Map([
            tool("ruby", { triggers: ["rake"] }),
            tool("jruby", { triggers: ["rake"] }),
          ]),
        }),
      ),
    ).toBe(
      "tools/ruby.sh: `triggers:` names `rake`, which the tool `jruby` (tools/jruby.sh) also triggers. Each tool installs its own program under that name, and a call of `rake` can run only one of them.",
    )
  })

  it("refuses a need nobody declares", () => {
    expect(rules(sources({ jobs: new Map([job("a", { needs: ["nowhere"] })]) }))).toContain(
      "unknown `needs:` entr(ies): nowhere",
    )
  })

  it("refuses a cycle that crosses kinds", () => {
    expect(
      rules(
        sources({
          jobs: new Map([job("a", { needs: ["b"] })]),
          processes: new Map([proc("b", { needs: ["a"] })]),
        }),
      ),
    ).toContain("a → b → a")
  })

  it("reports a cycle once, at the first unit on it", () => {
    const found = unitProblems(
      sources({
        jobs: new Map([job("a", { needs: ["b"] }), job("b", { needs: ["a"] })]),
      }),
      () => undefined,
    )
    expect(found.map((e) => e.message)).toEqual([
      expect.stringContaining("jobs/a.sh: `needs:` goes round in a circle: a → b → a."),
    ])
  })

  it("does not call a need unknown when its file is declared but did not parse", () => {
    expect(
      rules(sources({ jobs: new Map([job("a", { needs: ["broken"] })]) }), new Set(["broken"])),
    ).toBe("ok")
  })
})

describe("the problems units report", () => {
  it("reports every problem at once, each naming its file", () => {
    const found = unitProblems(
      sources({
        jobs: new Map([
          job("db"),
          job("gems"),
          job("lost", { needs: ["nowhere"] }),
          job("x", { needs: ["y"] }),
          job("y", { needs: ["x"] }),
        ]),
        processes: new Map([proc("db")]),
        tools: new Map([
          tool("ruby", { triggers: ["rake"] }),
          tool("jruby", { triggers: ["rake"] }),
        ]),
      }),
      () => undefined,
    ).map((e) => e.message)
    expect(found).toEqual([
      expect.stringContaining("processes/db.sh: `db` is also declared as a job (jobs/db.sh)."),
      expect.stringContaining(
        "tools/ruby.sh: `triggers:` names `rake`, which the tool `jruby` (tools/jruby.sh)",
      ),
      expect.stringContaining("jobs/lost.sh: unknown `needs:` entr(ies): nowhere"),
      expect.stringContaining("jobs/x.sh: `needs:` goes round in a circle: x → y → x."),
    ])
  })

  it("lists jobs, then processes, then tools, with each one's kind", () => {
    expect(
      unitsOf(
        sources({
          jobs: new Map([job("b"), job("a")]),
          processes: new Map([proc("web")]),
          tools: new Map([tool("rg")]),
        }),
      ).map((u) => `${u.kind}:${u.name}`),
    ).toEqual(["job:a", "job:b", "process:web", "tool:rg"])
  })
})
