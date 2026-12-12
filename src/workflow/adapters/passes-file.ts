// File-backed Passes: one empty file per key under `.orkestra/.database/passes/`, one
// file of units per unit key under `passes/units/`, and one file per check and checkout
// under `passes/trees/` naming the tree it last passed on there.
//
// The project's `.database`, not a checkout's, so a pass recorded in one trak's worktree
// counts in every other. Nothing is pruned: a record is an empty file, a unit file is the
// lines its checks wrote, and a key nothing will ask for again costs one directory entry.

import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import type { Check } from "../../library/types/check.js"
import { orkestraDir } from "../../library/adapters/library-fs.js"
import { platformPart } from "../../library/logic/platform-part.js"
import { Passes, type PassesShape } from "../ports/passes.js"
import { StoreFailed } from "../ports/store-errors.js"

const why = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const passesDir = (root: string): string => join(root, ".database", "passes")

/** Whose machine a key names: this one's, outside a test of a proof made on another. */
export interface Machine {
  readonly platform: string
  readonly arch: string
}

const THIS_MACHINE: Machine = { platform: process.platform, arch: process.arch }

/** Each unit once, and none where nothing was ever proven under the key. */
const readUnits = async (path: string): Promise<readonly string[]> => {
  try {
    return [...new Set((await readFile(path, "utf8")).split("\n").filter((u) => u !== ""))]
  } catch (cause) {
    if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") return []
    throw cause
  }
}

/** The part of a check's key that names the machine it ran on, as far as the check cares. */
const part = (check: Check, machine: Machine): string =>
  platformPart(check, machine.platform, machine.arch)

const sha = (text: string): string => createHash("sha256").update(text).digest("hex")

/** The text of the file at `path`, or `""` where there is none. */
const textOrNone = async (path: string): Promise<string> => {
  try {
    return await readFile(path, "utf8")
  } catch (cause) {
    if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") return ""
    throw cause
  }
}

/** `Passes.lastPassed` and `passedOn`: one file a check and checkout under `dir`, holding the tree. */
const lastTrees = (dir: string): Pick<PassesShape, "lastPassed" | "passedOn"> => {
  const file = (check: Check, cwd: string): string => join(dir, sha(`${check.name}\n${cwd}\n`))
  return {
    lastPassed: (check, cwd) =>
      Effect.tryPromise({
        // None kept is no pass in this checkout yet.
        try: async () => (await textOrNone(file(check, cwd))).trim() || undefined,
        catch: (cause) => new StoreFailed({ reason: why(cause) }),
      }),
    passedOn: (check, cwd, tree) =>
      Effect.tryPromise({
        try: async () => {
          await mkdir(dir, { recursive: true })
          await writeFile(file(check, cwd), `${tree}\n`)
        },
        catch: (cause) => new StoreFailed({ reason: why(cause) }),
      }),
  }
}

/** `startDir` rather than the root itself, mirroring every other file layer. */
export const FilePassesLayer = (
  startDir: string,
  machine: Machine = THIS_MACHINE,
): Layer.Layer<Passes, StoreFailed> =>
  Layer.effect(
    Passes,
    Effect.gen(function* () {
      const root = yield* orkestraDir(startDir).pipe(
        Effect.mapError((e) => new StoreFailed({ reason: `${e.path}: ${e.reason}` })),
      )
      const dir = passesDir(root)
      const unitsDir = join(dir, "units")
      const shape: PassesShape = {
        keyOf: (check, tree) =>
          Effect.tryPromise(() => readFile(check.path)).pipe(
            Effect.map((script) =>
              createHash("sha256")
                .update(`${tree}\n${check.name}\n${part(check, machine)}\n`)
                .update(script)
                .digest("hex"),
            ),
            // A script that cannot be read is one whose text cannot be in the key, so no
            // pass can be said to be its — and the run that follows reports why.
            Effect.orElseSucceed(() => undefined),
          ),
        has: (key) =>
          Effect.try({
            try: () => existsSync(join(dir, key)),
            catch: (cause) => new StoreFailed({ reason: why(cause) }),
          }),
        record: (key) =>
          Effect.tryPromise({
            try: async () => {
              await mkdir(dir, { recursive: true })
              await writeFile(join(dir, key), "")
            },
            catch: (cause) => new StoreFailed({ reason: why(cause) }),
          }),
        ...lastTrees(join(dir, "trees")),
        unitKeyOf: (check, tree) =>
          Effect.succeed(
            check.units === undefined || !check.cache
              ? undefined
              : createHash("sha256")
                  .update(`units\n${tree}\n${check.units}\n${part(check, machine)}\n`)
                  .digest("hex"),
          ),
        proven: (key) =>
          Effect.tryPromise({
            try: () => readUnits(join(unitsDir, key)),
            catch: (cause) => new StoreFailed({ reason: why(cause) }),
          }),
        prove: (key, units) =>
          units.length === 0
            ? Effect.void
            : Effect.tryPromise({
                try: async () => {
                  await mkdir(unitsDir, { recursive: true })
                  await appendFile(join(unitsDir, key), units.map((u) => `${u}\n`).join(""))
                },
                catch: (cause) => new StoreFailed({ reason: why(cause) }),
              }),
      }
      return shape
    }),
  )
