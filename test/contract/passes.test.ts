// The Passes port's contract, run against both adapters: a key is the same for the same
// tree and script, different when either moves, and absent for a script nobody can read;
// a key recorded is one `has` finds, in any later layer over the same project for the
// file adapter. A unit key is shared by every check with the label, and its units come
// back once each.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, type Layer } from "effect"
import { afterAll, describe, expect, it } from "vitest"
import type { Check } from "../../src/library/types/check.js"
import { FilePassesLayer, type Machine } from "../../src/workflow/adapters/passes-file.js"
import { MemoryPassesLayer } from "../../src/workflow/adapters/passes-memory.js"
import { Passes } from "../../src/workflow/ports/passes.js"
import type { StoreFailed } from "../../src/workflow/ports/store-errors.js"

const scratch = mkdtempSync(join(tmpdir(), "orkestra-passes-contract-"))
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true })
})

/** A project with an `.orkestra/`, so the file adapter finds its root. */
const project = (): string => {
  const dir = mkdtempSync(join(scratch, "project-"))
  mkdirSync(join(dir, ".orkestra"))
  return dir
}

const script = (dir: string, text: string): Check => {
  const path = join(dir, "verify.sh")
  writeFileSync(path, text)
  return {
    name: "verify",
    description: "d",
    timeoutSeconds: 60,
    askedEverySeconds: undefined,
    exclusive: false,
    cache: true,
    ignoresLinguistGenerated: false,
    units: undefined,
    cacheAcross: "platform" as const,
    path,
  }
}

const run = <A>(
  layer: Layer.Layer<Passes, StoreFailed>,
  body: Effect.Effect<A, StoreFailed, Passes>,
) => Effect.runPromise(Effect.provide(body, layer))

describe.each([
  { label: "file", layer: (dir: string) => FilePassesLayer(dir) },
  { label: "memory", layer: () => MemoryPassesLayer },
])("Passes contract: $label", ({ layer }) => {
  it("keys the same tree and script the same way, and either moving changes it", async () => {
    const dir = project()
    const keys = await run(
      layer(dir),
      Effect.gen(function* () {
        const passes = yield* Passes
        const check = script(dir, "pnpm verify\n")
        const first = yield* passes.keyOf(check, "tree-a")
        const same = yield* passes.keyOf(check, "tree-a")
        const otherTree = yield* passes.keyOf(check, "tree-b")
        const edited = yield* passes.keyOf(script(dir, "pnpm verify --strict\n"), "tree-a")
        return { first, same, otherTree, edited }
      }),
    )
    expect(keys.first).toBeDefined()
    expect(keys.same).toBe(keys.first)
    expect(new Set([keys.first, keys.otherTree, keys.edited]).size).toBe(3)
  })

  it("has no key for a script that cannot be read", async () => {
    const dir = project()
    const missing = { ...script(dir, "x\n"), path: join(dir, "gone.sh") }
    expect(
      await run(
        layer(dir),
        Effect.flatMap(Passes, (p) => p.keyOf(missing, "tree-a")),
      ),
    ).toBe(undefined)
  })

  it("finds a key once it is recorded, and only that key", async () => {
    const dir = project()
    const found = await run(
      layer(dir),
      Effect.gen(function* () {
        const passes = yield* Passes
        const before = yield* passes.has("k1")
        yield* passes.record("k1")
        return [before, yield* passes.has("k1"), yield* passes.has("k2")]
      }),
    )
    expect(found).toEqual([false, true, false])
  })

  it("keys units by tree and label, so two checks sharing a label share them", async () => {
    const dir = project()
    const keys = await run(
      layer(dir),
      Effect.gen(function* () {
        const passes = yield* Passes
        const light = { ...script(dir, "light\n"), name: "verify-light", units: "vitest" }
        const full = { ...script(dir, "full\n"), units: "vitest" }
        return {
          light: yield* passes.unitKeyOf(light, "tree-a"),
          full: yield* passes.unitKeyOf(full, "tree-a"),
          moved: yield* passes.unitKeyOf(full, "tree-b"),
          other: yield* passes.unitKeyOf({ ...full, units: "jest" }, "tree-a"),
          none: yield* passes.unitKeyOf(script(dir, "x\n"), "tree-a"),
          uncached: yield* passes.unitKeyOf({ ...full, cache: false }, "tree-a"),
        }
      }),
    )
    expect(keys.light).toBeDefined()
    expect(keys.full).toBe(keys.light)
    expect(new Set([keys.full, keys.moved, keys.other]).size).toBe(3)
    expect([keys.none, keys.uncached]).toEqual([undefined, undefined])
  })

  it("hands back each unit proven under a key once, and none under another", async () => {
    const dir = project()
    const proven = await run(
      layer(dir),
      Effect.gen(function* () {
        const passes = yield* Passes
        const before = yield* passes.proven("u1")
        yield* passes.prove("u1", ["a.test.ts", "b.test.ts"])
        yield* passes.prove("u1", ["b.test.ts", "c.test.ts"])
        return [before, yield* passes.proven("u1"), yield* passes.proven("u2")]
      }),
    )
    expect(proven).toEqual([[], ["a.test.ts", "b.test.ts", "c.test.ts"], []])
  })
})

describe.each([
  { label: "file", layer: (dir: string) => FilePassesLayer(dir) },
  { label: "memory", layer: () => MemoryPassesLayer },
])("Passes contract, the tree a check last passed on: $label", ({ layer }) => {
  it("keeps the tree a check last passed on per checkout, whatever its script says", async () => {
    const dir = project()
    const trees = await run(
      layer(dir),
      Effect.gen(function* () {
        const passes = yield* Passes
        const check = script(dir, "light\n")
        const before = yield* passes.lastPassed(check, "/a")
        yield* passes.passedOn(check, "/a", "tree-a")
        yield* passes.passedOn(check, "/a", "tree-b")
        return {
          before,
          kept: yield* passes.lastPassed(script(dir, "edited\n"), "/a"),
          elsewhere: yield* passes.lastPassed(check, "/b"),
          other: yield* passes.lastPassed({ ...check, name: "other" }, "/a"),
        }
      }),
    )
    expect(trees).toEqual({
      before: undefined,
      kept: "tree-b",
      elsewhere: undefined,
      other: undefined,
    })
  })
})

describe("Passes: file", () => {
  it("keeps a record for the next layer over the same project", async () => {
    const dir = project()
    await run(
      FilePassesLayer(dir),
      Effect.flatMap(Passes, (p) => p.record("k1")),
    )
    expect(
      await run(
        FilePassesLayer(dir),
        Effect.flatMap(Passes, (p) => p.has("k1")),
      ),
    ).toBe(true)
  })
})

describe("Passes: file, across machines", () => {
  const unitKey = (dir: string, machine: Machine, cacheAcross: "os" | "platform") =>
    run(
      FilePassesLayer(dir, machine),
      Effect.flatMap(Passes, (p) =>
        p.unitKeyOf({ ...script(dir, "x\n"), units: "vitest", cacheAcross }, "tree-a"),
      ),
    )
  const arm = { platform: "linux", arch: "arm64" }
  const x64 = { platform: "linux", arch: "x64" }
  const mac = { platform: "darwin", arch: "arm64" }

  it("finds a proof made on another architecture under `cache_across: os`", async () => {
    const dir = project()
    expect(await unitKey(dir, arm, "os")).toBe(await unitKey(dir, x64, "os"))
    expect(await unitKey(dir, arm, "os")).not.toBe(await unitKey(dir, mac, "os"))
  })

  it("keeps the architectures apart by default", async () => {
    const dir = project()
    expect(await unitKey(dir, arm, "platform")).not.toBe(await unitKey(dir, x64, "platform"))
  })

  it("keeps units for the next layer over the same project", async () => {
    const dir = project()
    await run(
      FilePassesLayer(dir),
      Effect.flatMap(Passes, (p) => p.prove("u1", ["a.test.ts"])),
    )
    expect(
      await run(
        FilePassesLayer(dir),
        Effect.flatMap(Passes, (p) => p.proven("u1")),
      ),
    ).toEqual(["a.test.ts"])
  })
})
