// The mermaid adapter against the real parser, in the process of its own it runs in, and
// against parsers that die or never answer. Each parser started leaves a file named for its
// pid, which is how a test asks whether one is still running.

import { fork } from "node:child_process"
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { Cause, Duration, Effect, Exit, Fiber, ManagedRuntime } from "effect"
import { afterAll, describe, expect, it, vi } from "vitest"
import { MermaidDiagramsLayer } from "../../src/agent/adapters/diagrams-mermaid.js"
import { Diagrams } from "../../src/agent/ports/diagrams.js"
import { DIAGRAM_PARSER } from "../../src/app/packaged.js"

const VALID = "flowchart TD\n  A --> B"
const INVALID = "flowchart TD\n  A -->"
const REFUSED = /^Parse error on line \d+:/u

const refusal = (source: string) => Effect.flatMap(Diagrams, (d) => d.refusal(source))

/** One parser for every case that asks only what it answers, since each load costs a process. */
const shared = ManagedRuntime.make(MermaidDiagramsLayer(DIAGRAM_PARSER))
const answered = (source: string) => shared.runPromise(refusal(source))

afterAll(() => shared.dispose())

/**
 * A parser that records its pid, runs `first` where it is the first one started, and is the
 * real one from there.
 */
const recorded = (first = "") => {
  const dir = mkdtempSync(join(tmpdir(), "orkestra-diagrams-"))
  const pids = join(dir, "pids")
  mkdirSync(pids)
  const entry = join(dir, "parser.mjs")
  writeFileSync(
    entry,
    `import { readdirSync, writeFileSync } from "node:fs"
const first = readdirSync(${JSON.stringify(pids)}).length === 0
writeFileSync(${JSON.stringify(pids)} + "/" + process.pid, "")
if (first) { ${first} }
await import(${JSON.stringify(pathToFileURL(DIAGRAM_PARSER).href)})
`,
  )
  return { entry, started: () => readdirSync(pids).map(Number) }
}

/** A parser that starts and answers nothing. */
const SILENT = `process.on("message", () => {}); await new Promise(() => {})`

const running = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const allGone = (parser: { readonly started: () => readonly number[] }) =>
  Effect.promise(() =>
    vi.waitFor(
      () => {
        expect(parser.started().filter(running)).toEqual([])
      },
      { timeout: 10_000 },
    ),
  )

const startedCount = (parser: { readonly started: () => readonly number[] }, count: number) =>
  Effect.promise(() =>
    vi.waitFor(
      () => {
        expect(parser.started()).toHaveLength(count)
      },
      { timeout: 10_000 },
    ),
  )

describe("MermaidDiagramsLayer", () => {
  it.each([
    ["flowchart", "flowchart TD\n  A[Start] -->|go| B[End]"],
    ["state", "stateDiagram-v2\n  [*] --> Idle: begin\n  Idle --> Busy"],
    ["class", "classDiagram\n  class Animal {\n    +int age\n  }\n  Animal <|-- Dog : extends"],
    [
      "gantt",
      "gantt\n  title Plan\n  dateFormat YYYY-MM-DD\n  section Build\n  Task :a1, 2024-01-01, 3d",
    ],
  ])("accepts a labelled %s", async (_, source) => {
    expect(await answered(source)).toBeUndefined()
  })

  it("refuses a dangling edge in mermaid's own words", async () => {
    expect(await answered(INVALID)).toMatch(REFUSED)
  })

  it("refuses a diagram type mermaid does not have", async () => {
    expect(await answered("notADiagram\n  A --> B")).toContain("No diagram type detected")
  })

  it("leaves no window in the engine's process", async () => {
    await answered('pie\n  "a": 1')
    expect("window" in globalThis).toBe(false)
  })
})

describe("the parser's process", () => {
  it("is gone after use, and a later check starts another that answers the same", async () => {
    const parser = recorded()
    await Effect.gen(function* () {
      expect(yield* refusal(INVALID)).toMatch(REFUSED)
      yield* allGone(parser)
      expect(parser.started()).toHaveLength(1)

      expect(yield* refusal(INVALID)).toMatch(REFUSED)
      expect(parser.started()).toHaveLength(2)
    }).pipe(
      Effect.provide(MermaidDiagramsLayer(parser.entry, Duration.millis(20))),
      Effect.runPromise,
    )
  })

  it("answers two checks at once, each with its own answer, from one load", async () => {
    const parser = recorded()
    const answers = await Effect.all([refusal(VALID), refusal(INVALID)], {
      concurrency: "unbounded",
    }).pipe(Effect.provide(MermaidDiagramsLayer(parser.entry)), Effect.runPromise)
    expect(answers).toEqual([undefined, expect.stringMatching(REFUSED)])
    expect(parser.started()).toHaveLength(1)
  })

  it("does not outlive the check it was started for, when that check is interrupted", async () => {
    const parser = recorded(SILENT)
    await Effect.gen(function* () {
      const check = yield* Effect.fork(refusal(VALID))
      yield* startedCount(parser, 1)
      yield* Fiber.interrupt(check)
      yield* allGone(parser)
      expect(yield* refusal(VALID)).toBeUndefined()
    }).pipe(Effect.provide(MermaidDiagramsLayer(parser.entry)), Effect.runPromise)
  })

  it("stays for the check still waiting when another is interrupted", async () => {
    const parser = recorded()
    const answer = await Effect.gen(function* () {
      const interrupted = yield* Effect.fork(refusal(VALID))
      const kept = yield* Effect.fork(refusal(INVALID))
      yield* startedCount(parser, 1)
      yield* Fiber.interrupt(interrupted)
      return yield* Fiber.join(kept)
    }).pipe(Effect.provide(MermaidDiagramsLayer(parser.entry)), Effect.runPromise)
    expect(answer).toMatch(REFUSED)
    expect(parser.started()).toHaveLength(1)
  })

  it.each([
    ["cannot load", "process.exit(3)", "exit code 3"],
    ["is killed", 'process.kill(process.pid, "SIGKILL")', "SIGKILL"],
  ])("fails every check waiting on one that %s, and the next check works", async (_, how, why) => {
    const parser = recorded(how)
    await Effect.gen(function* () {
      const [one, two] = yield* Effect.all(
        [Effect.exit(refusal(VALID)), Effect.exit(refusal(INVALID))],
        { concurrency: "unbounded" },
      )
      for (const exit of [one, two]) {
        const cause = Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "answered"
        expect(cause).toContain(`the diagram parser ended before it answered: ${why}`)
      }
      expect(yield* refusal(INVALID)).toMatch(REFUSED)
    }).pipe(Effect.provide(MermaidDiagramsLayer(parser.entry)), Effect.runPromise)
  })

  it("ends with the layer, before its idle time is up", async () => {
    const parser = recorded()
    await refusal(VALID).pipe(
      Effect.provide(MermaidDiagramsLayer(parser.entry)),
      Effect.zipRight(allGone(parser)),
      Effect.runPromise,
    )
    expect(parser.started()).toHaveLength(1)
  })

  it("ends by itself when the engine is gone", async () => {
    const child = fork(DIAGRAM_PARSER, [], { execArgv: [], env: {} })
    const ended = new Promise((resolve) => child.once("exit", resolve))
    child.disconnect()
    expect(await ended).toBe(0)
  })

  it("is handed none of the engine's environment", async () => {
    const parser = recorded(
      'process.on("message", ({ id }) => process.send({ id, reason: Object.keys(process.env).join() })); await new Promise(() => {})',
    )
    const names = await refusal(VALID).pipe(
      Effect.provide(MermaidDiagramsLayer(parser.entry)),
      Effect.runPromise,
    )
    expect(process.env["PATH"]).toBeDefined()
    expect(names ?? "").not.toContain("PATH")
  })
})

describe("a parser that never answers", () => {
  it("ends at one check's limit with every other check waiting on it, and the next starts another", async () => {
    const parser = recorded(SILENT)
    await Effect.gen(function* () {
      const first = yield* Effect.fork(Effect.exit(refusal(VALID)))
      yield* startedCount(parser, 1)
      const second = yield* Effect.fork(Effect.exit(refusal(VALID)))
      const firstExit = yield* Fiber.join(first)

      // Asked while the second is short of its own limit, so a parser kept for it would be
      // sent this one too.
      expect(yield* refusal(INVALID)).toMatch(REFUSED)
      expect(parser.started()).toHaveLength(2)
      for (const exit of [firstExit, yield* Fiber.join(second)]) {
        const cause = Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "answered"
        expect(cause).toContain("the diagram parser did not answer in time")
      }
      expect(parser.started().filter(running)).toHaveLength(1)
    }).pipe(
      Effect.provide(MermaidDiagramsLayer(parser.entry, undefined, Duration.seconds(3))),
      Effect.runPromise,
    )
  })
})

describe("the environment of the parser", () => {
  it("holds nothing the engine's process does", async () => {
    const dir = mkdtempSync(join(tmpdir(), "orkestra-diagrams-env-"))
    const entry = join(dir, "parser.mjs")
    writeFileSync(
      entry,
      `process.on("message", ({ id }) => process.send({ id, reason: Object.keys(process.env).join(" ") }))`,
    )
    vi.stubEnv("ONLY_PROCESS", "process")
    try {
      const names = await Effect.runPromise(
        refusal(VALID).pipe(Effect.provide(MermaidDiagramsLayer(entry))),
      )
      expect(names).toBeDefined()
      expect(names).not.toContain("ONLY_PROCESS")
      expect(names).not.toContain("PATH")
      expect(names).not.toContain("HOME")
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe("what the parser prints", () => {
  it("goes line by line to the console of the engine that started it", async () => {
    const parser = recorded('process.stderr.write("one\\ntwo\\n")')
    const lines: unknown[] = []
    const print = vi.spyOn(console, "error").mockImplementation((line) => void lines.push(line))
    try {
      await refusal(VALID).pipe(
        Effect.zipRight(
          Effect.promise(() => vi.waitFor(() => expect(lines).toEqual(["one", "two"]))),
        ),
        Effect.provide(MermaidDiagramsLayer(parser.entry)),
        Effect.runPromise,
      )
    } finally {
      print.mockRestore()
    }
  })
})
