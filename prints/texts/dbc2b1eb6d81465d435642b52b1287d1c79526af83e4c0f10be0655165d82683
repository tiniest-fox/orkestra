// The unit tools a step's turn is offered on its `orkestra-trak` server: `units_status`,
// what the engine runs for the trak and where each unit stands in its checkout, and
// `check_units`, whether the checkout's own unit files would load. Neither changes what the
// engine has loaded or runs: no reload, no shim written, no unit queued or stopped.

import { Effect, Option, Schema } from "effect"
import {
  CHECKOUT_UNIT_DIRS,
  checkoutUnitsOf,
  readCheckoutUnits,
} from "../library/adapters/library-fs.js"
import { readUnitFiles, type UnitFiles } from "../library/logic/assemble.js"
import { unitsOf } from "../library/logic/units.js"
import { Lib } from "../library/ports/library.js"
import type { UnitOf } from "../library/types/unit.js"
import type { CheckoutPlace } from "../vcs/logic/paths.js"
import { Sandboxes, type SandboxesShape } from "../vcs/ports/sandboxes.js"
import type { Trak } from "../workflow/domain/trak.js"
import { Units, type UnitStanding } from "../workflow/ports/units.js"
import { workdir } from "./drive.js"
import { did, refused, withArgs } from "./tool-answer.js"

/**
 * Each unit tool's arguments, offered at every turn. The description is the template
 * `trak/tool-<name>`, as every engine tool's is.
 */
export const UNIT_TOOLS = {
  units_status: Schema.Struct({}),
  check_units: Schema.Struct({}),
} as const

export type UnitTool = keyof typeof UNIT_TOOLS

export const isUnitTool = (name: string): name is UnitTool => Object.hasOwn(UNIT_TOOLS, name)

export const unitToolNames = (): readonly UnitTool[] => Object.keys(UNIT_TOOLS).filter(isUnitTool)

/**
 * Where each unit stands: what the engine holds for the checkout, or — where it holds none,
 * as after a restart — what the trak's log says ran there. A process is not on the log.
 */
const standingsOf = (trak: Trak) =>
  Effect.gen(function* () {
    const units = yield* Effect.serviceOption(Units)
    const held = Option.isSome(units) ? yield* units.value.standings(trak.id) : undefined
    return (name: string): UnitStanding | undefined => held?.get(name) ?? trak.units.get(name)
  })

/** One unit as `trak/tool-result` words it: a flag for its state, and its keys. */
const unitRow = (u: UnitOf, standing: UnitStanding | undefined) => ({
  name: u.name,
  kind: u.kind,
  lazy: standing === undefined || standing === "lazy",
  queued: standing === "queued",
  running: standing === "running",
  passed: standing === "passed",
  failed: standing === "failed",
  triggers: u.triggers.map((t) => `\`${t}\``).join(", "),
  warm: u.warm,
  needs: u.needs.map((n) => `\`${n}\``).join(", "),
})

const unitsStatus = (trak: Trak) =>
  Effect.gen(function* () {
    const units = unitsOf(yield* Lib)
    if (units.length === 0) return did({ noUnits: true })
    const standing = yield* standingsOf(trak)
    return did({ units: units.map((u) => unitRow(u, standing(u.name))) })
  })

const decoder = new TextDecoder()

/** A checkout's unit files out of its sandbox, or why they could not be read. */
const collected = (sandboxes: SandboxesShape, place: CheckoutPlace, checkout: string) =>
  Effect.gen(function* () {
    const texts: Record<keyof typeof CHECKOUT_UNIT_DIRS, ReadonlyMap<string, string>> = {
      jobs: new Map(),
      processes: new Map(),
      tools: new Map(),
    }
    for (const kind of ["jobs", "processes", "tools"] as const) {
      const at = { trak: place.trak, path: `${place.path}/${CHECKOUT_UNIT_DIRS[kind]}` }
      const files = yield* sandboxes.collect(at, { wake: false })
      if (files === "stopped") return "its sandbox is stopped."
      if (files === "absent") continue
      texts[kind] = new Map([...files].map(([name, bytes]) => [name, decoder.decode(bytes)]))
    }
    return checkoutUnitsOf(checkout, texts)
  }).pipe(Effect.catchTag("GitFailed", (e) => Effect.succeed(e.reason)))

/** The checkout's own unit files, read where the checkout is, or why they could not be. */
const checkoutFiles = (checkout: string) =>
  Effect.gen(function* () {
    const sandboxes = Option.getOrUndefined(yield* Effect.serviceOption(Sandboxes))
    const place = sandboxes === undefined ? undefined : yield* sandboxes.placeOf(checkout)
    if (sandboxes !== undefined && place !== undefined)
      return yield* collected(sandboxes, place, checkout)
    return yield* readCheckoutUnits(checkout).pipe(
      Effect.catchTag("LoadFailed", (e) => Effect.succeed(e.message)),
    )
  })

const declared = (files: UnitFiles): number =>
  files.jobs.size + files.processes.size + files.tools.size

/** Whether the checkout's unit files load, judged as the project's load judges them. */
const checkUnits = (trak: Trak) =>
  Effect.gen(function* () {
    if (trak.worktree === undefined) return refused({ noCheckout: true })
    const files = yield* checkoutFiles(workdir(trak))
    if (typeof files === "string") return refused({ unitsUnreadable: files })
    if (declared(files) === 0) return did({ noUnitFiles: true })
    const { problems } = readUnitFiles(files)
    if (problems.length === 0) return did({ unitsLoad: String(declared(files)) })
    return did({ unitProblems: problems.map((p) => ({ shown: p.path, reason: p.reason })) })
  })

export const unitCall = (trak: Trak, name: UnitTool, args: unknown) => {
  switch (name) {
    case "units_status":
      return withArgs(UNIT_TOOLS.units_status, args, () => unitsStatus(trak))
    case "check_units":
      return withArgs(UNIT_TOOLS.check_units, args, () => checkUnits(trak))
  }
}
