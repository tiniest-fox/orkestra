// `pnpm build`, into a directory of the test's own so a running engine's `dist/` is left
// alone: the bundle holds each entry point beside the engine, and a host calling
// `buildEngine` gets its own bundles and assets beside the engine's. No entry point holds the
// diagram parser, and the build still checks a diagram with no `node_modules` above it.
//
// **esbuild's reads are this file's to name.** Its binary reads every source the bundle
// holds where no recording hook sees it, so the build is handed skore's `SKORE_RECORDING_VOUCHED`
// and this file reads each input esbuild's metafile lists, with every `package.json` that
// decided how one resolved. Without those reads the file would be skipped after an edit to
// a source only the bundle holds.

import { execFile } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, relative, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { promisify } from "node:util"
import { Cause, Effect, Exit } from "effect"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { MermaidDiagramsLayer } from "../../src/agent/adapters/diagrams-mermaid.js"
import { Diagrams } from "../../src/agent/ports/diagrams.js"

const CHECK_DIAGRAMS = new URL("../fixtures/host-entry/check-diagrams.ts", import.meta.url).pathname
const TSX = join(process.cwd(), "node_modules", ".bin", "tsx")
let out = ""
let host = ""

/** Read the first `name` at or above `from`, unless a directory on the way was walked. */
const readNearest = (from: string, name: string, walked: Set<string>): void => {
  for (let dir = from; !walked.has(dir); dir = dirname(dir)) {
    walked.add(dir)
    const at = join(dir, name)
    if (existsSync(at)) {
      readFileSync(at)
      return
    }
    if (dirname(dir) === dir) return
  }
}

/**
 * Every source esbuild read, with the nearest `package.json` and `tsconfig.json` to each,
 * which decide how it resolved and compiled. The root `tsconfig.json` is recorded for every
 * file; `shared/`'s is not.
 */
const readInputs = (metafile: string): void => {
  const meta: unknown = JSON.parse(readFileSync(metafile, "utf8"))
  const inputs: unknown =
    typeof meta === "object" && meta !== null ? Reflect.get(meta, "inputs") : {}
  const manifests = new Set<string>()
  const tsconfigs = new Set<string>()
  for (const input of Object.keys(typeof inputs === "object" && inputs !== null ? inputs : {})) {
    const path = resolve(input)
    readFileSync(path)
    readNearest(dirname(path), "package.json", manifests)
    readNearest(dirname(path), "tsconfig.json", tsconfigs)
  }
}

const entriesOf = (value: unknown): readonly (readonly [string, unknown])[] =>
  typeof value === "object" && value !== null ? Object.entries(value) : []

const field = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, name) : undefined

/** The packages of the diagram parser, by where esbuild's metafile says a source lies. */
const PARSER_PACKAGE = /node_modules\/(?:mermaid|@mermaid-js|elkjs|happy-dom)\//u

/**
 * Each entry file of the build in `dist`, with the parser's sources among what loading it
 * loads: its own, and those of every file reached from it by static imports alone.
 */
const parserSourcesByEntry = (
  dist: string,
  metafile: string,
): Readonly<Record<string, readonly string[]>> => {
  const meta: unknown = JSON.parse(readFileSync(metafile, "utf8"))
  const outputs = new Map(
    entriesOf(field(meta, "outputs")).map(([file, output]) => [relative(dist, file), output]),
  )
  const loadedBy = (file: string, seen = new Set<string>()): Set<string> => {
    if (seen.has(file)) return seen
    seen.add(file)
    const imports = field(outputs.get(file), "imports")
    for (const one of Array.isArray(imports) ? imports : []) {
      if (field(one, "kind") !== "import-statement" || field(one, "external") === true) continue
      loadedBy(relative(dist, String(field(one, "path"))), seen)
    }
    return seen
  }
  // esbuild calls the target of a dynamic import an entry point too, and puts it in a chunk.
  const entries = [...outputs.entries()]
    .filter(
      ([file, output]) => field(output, "entryPoint") !== undefined && !file.startsWith("chunks/"),
    )
    .map(([file]) => file)
  return Object.fromEntries(
    entries.map((file) => [
      file,
      [...loadedBy(file)]
        .flatMap((loaded) => entriesOf(field(outputs.get(loaded), "inputs")).map(([path]) => path))
        .filter((path) => PARSER_PACKAGE.test(path)),
    ]),
  )
}

/** A host's build script, in the test's own directory, adding two bundles and one asset. */
const hostScript = (dir: string): string => {
  const engine = pathToFileURL(join(process.cwd(), "src", "build.ts")).href
  const root = process.cwd()
  return `import { buildEngine } from ${JSON.stringify(engine)}
await buildEngine({
  out: ${JSON.stringify(join(dir, "dist"))},
  metafile: ${JSON.stringify(join(dir, "meta.json"))},
  entryPoints: [
    { in: ${JSON.stringify(join(root, "src", "docs-check.ts"))}, out: "host/docs-check" },
    { in: ${JSON.stringify(CHECK_DIAGRAMS)}, out: "host/check-diagrams" },
  ],
  assets: [{ source: ${JSON.stringify(join(dir, "build.mts"))}, at: "host/build.mts" }],
})
`
}

const buildAsScript = async (): Promise<void> => {
  out = await mkdtemp(join(tmpdir(), "orkestra-build-"))
  const metafile = join(out, "meta.json")
  await promisify(execFile)(TSX, ["src/build.ts", "--out", out, "--metafile", metafile], {
    env: { ...process.env, SKORE_RECORDING_VOUCHED: "esbuild" },
  })
  readInputs(metafile)
}

const buildAsHost = async (): Promise<void> => {
  host = await mkdtemp(join(tmpdir(), "orkestra-host-build-"))
  const script = join(host, "build.mts")
  await writeFile(script, hostScript(host))
  await promisify(execFile)(TSX, [script], {
    env: { ...process.env, SKORE_RECORDING_VOUCHED: "esbuild" },
  })
  readInputs(join(host, "meta.json"))
}

beforeAll(async () => {
  await Promise.all([buildAsScript(), buildAsHost()])
}, 120_000)

afterAll(async () => {
  await rm(out, { recursive: true, force: true })
  await rm(host, { recursive: true, force: true })
})

describe("pnpm build", () => {
  it("bundles each entry point beside the engine", () => {
    for (const entry of ["serve.js", "ork.js", "diagram-parser.js"]) {
      expect(existsSync(join(out, entry))).toBe(true)
    }
  })

  it("builds a host's entry points and assets beside the engine's", () => {
    for (const file of [
      "serve.js",
      "host/docs-check.js",
      "host/check-diagrams.js",
      "host/build.mts",
      "src/prompts/templates",
    ]) {
      expect(existsSync(join(host, "dist", file))).toBe(true)
    }
  })

  it("loads no part of the diagram parser with any entry point, a host's included", () => {
    expect(parserSourcesByEntry(join(host, "dist"), join(host, "meta.json"))).toEqual({
      "serve.js": [],
      "ork.js": [],
      "diagram-parser.js": [],
      "host/docs-check.js": [],
      "host/check-diagrams.js": [],
    })
  })

  it("checks a diagram away from the checkout, and exits with the parser still idle", async () => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        join(host, "dist", "host", "check-diagrams.js"),
        "flowchart TD\n  A --> B",
        "flowchart TD\n  A -->",
      ],
      { cwd: host, timeout: 20_000 },
    )
    expect(JSON.parse(stdout)).toEqual([
      "accepted",
      expect.stringMatching(/^Parse error on line \d+:/u),
    ])
  })

  const SEQUENCE = ["sequenceDiagram-", "sequenceDiagram\n  A->>B: hi"] as const
  const PIE = ["pie-", 'pie\n  "a": 1'] as const

  it.each([
    ["is missing", ...SEQUENCE, () => undefined],
    ["is cut short", ...SEQUENCE, (code: string) => code.slice(0, code.length / 2)],
    ["is cut before its exports", ...SEQUENCE, () => "var diagram = {};\n"],
    ["throws as it loads", ...SEQUENCE, (code: string) => `throw new Error("broken");\n${code}`],
    ["is missing from a type's own library", ...PIE, () => undefined],
  ])("fails a check whose code %s, and answers the next", async (_, chunk, source, damaged) => {
    const chunks = join(mkdtempSync(join(tmpdir(), "orkestra-damaged-")), "chunks")
    const dist = dirname(chunks)
    cpSync(join(host, "dist"), dist, { recursive: true })
    const [name, ...others] = readdirSync(chunks).filter((file) => file.startsWith(chunk))
    expect(others).toEqual([])
    const file = join(chunks, String(name))
    const code = readFileSync(file, "utf8")
    const damage = damaged(code)
    if (damage === undefined) rmSync(file)
    else writeFileSync(file, damage)

    await Effect.gen(function* () {
      const { refusal } = yield* Diagrams
      expect(yield* refusal("flowchart TD\n  A --> B")).toBeUndefined()
      const exit = yield* Effect.exit(refusal(source))
      const cause = Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "answered"
      expect(cause).toContain("the diagram parser ended before it answered")

      writeFileSync(file, code)
      expect(yield* refusal(source)).toBeUndefined()
    }).pipe(
      Effect.provide(MermaidDiagramsLayer(join(dist, "diagram-parser.js"))),
      Effect.runPromise,
    )
  })
})
