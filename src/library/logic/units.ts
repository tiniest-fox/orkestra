// logic: jobs, processes and tools seen as one set of units — the rules that hold across
// the three kinds, and the one list the scheduler and the shim writer read.

import { Either } from "effect"
import { LoadFailed } from "../types/errors.js"
import type { Job } from "../types/job.js"
import type { HostedProcess } from "../types/process.js"
import type { SandboxTool } from "../types/tool.js"
import type { UnitKind, UnitOf, UnitPlace } from "../types/unit.js"

/** The three kinds' declarations, as the library holds them. */
export interface UnitSources {
  readonly jobs: ReadonlyMap<string, Job>
  readonly processes: ReadonlyMap<string, HostedProcess>
  readonly tools: ReadonlyMap<string, SandboxTool>
}

const DIRS: Record<UnitKind, string> = { job: "jobs", process: "processes", tool: "tools" }

/** One kind's declarations as units, in name order. */
const unitsOfKind = (
  kind: UnitKind,
  m: ReadonlyMap<string, Omit<UnitOf, "kind" | "place"> & { readonly place?: UnitPlace }>,
): UnitOf[] =>
  [...m.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((u) => ({
      name: u.name,
      kind,
      triggers: u.triggers,
      warm: u.warm,
      priority: u.priority,
      needs: u.needs,
      place: u.place,
    }))

/** Every unit, jobs first, then processes, then tools, each kind in name order. */
export const unitsOf = (src: UnitSources): readonly UnitOf[] => [
  ...unitsOfKind("job", src.jobs),
  ...unitsOfKind("process", src.processes),
  ...unitsOfKind("tool", src.tools),
]

/**
 * The name under `needs:` that waits for the project's `setup.sh` to pass in the checkout
 * rather than for a unit. Reserved: no unit file may take it, so it means one thing.
 */
export const SETUP_NEED = "setup"

/**
 * What a process's `needs:` may name beside processes: every job and tool, and
 * `SETUP_NEED`. None of them is a process the supervisor starts.
 */
export const otherUnits = (src: Pick<UnitSources, "jobs" | "tools">): ReadonlySet<string> =>
  new Set([...src.jobs.keys(), ...src.tools.keys(), SETUP_NEED])

/** The path back to `origin` along `needs:`, ending where it started, or nothing. */
export const cycleFrom = (
  origin: string,
  path: readonly string[],
  needsOf: (name: string) => readonly string[],
): readonly string[] | undefined => {
  const last = path.at(-1) ?? origin
  for (const next of needsOf(last)) {
    if (next === origin) return [...path, next]
    if (path.includes(next)) continue
    const found = cycleFrom(origin, [...path, next], needsOf)
    if (found !== undefined) return found
  }
  return undefined
}

const refused = (path: string, reason: string) => Either.left(new LoadFailed({ path, reason }))

/**
 * One name space across the three kinds, none of them `SETUP_NEED`, one owner for each
 * trigger, every name under `needs:` declared or `SETUP_NEED`, and no `needs:` that comes
 * back round. `shown` is the file a person
 * would open for a unit, which a refusal names.
 */
export const unitRules = (
  src: UnitSources,
  shown: (kind: UnitKind, name: string) => string | undefined,
): Either.Either<void, LoadFailed> => {
  const units = unitsOf(src)
  const shownOf = (u: UnitOf): string => shown(u.kind, u.name) ?? `${DIRS[u.kind]}/${u.name}.sh`
  const byName = new Map<string, UnitOf>()
  const byTrigger = new Map<string, UnitOf>()
  for (const u of units) {
    if (u.name === SETUP_NEED) {
      return refused(
        shownOf(u),
        `\`${SETUP_NEED}\` cannot be a ${u.kind} name — \`needs: [${SETUP_NEED}]\` waits for \`.orkestra/worktrees/setup.sh\` to pass. Rename the file.`,
      )
    }
    const taken = byName.get(u.name)
    if (taken !== undefined) {
      return refused(
        shownOf(u),
        `\`${u.name}\` is also declared as a ${taken.kind} (${shownOf(taken)}). A unit's \`needs:\` names another by its filename alone, so a job, a process and a tool cannot share one.`,
      )
    }
    byName.set(u.name, u)
    for (const t of u.triggers) {
      const owner = byTrigger.get(t)
      if (owner !== undefined) {
        return refused(
          shownOf(u),
          `\`triggers:\` names \`${t}\`, which \`${owner.name}\` (${shownOf(owner)}) already triggers. A call of \`${t}\` runs one shim, which can wait for one unit — list the other under this one's \`needs:\` instead.`,
        )
      }
      byTrigger.set(t, u)
    }
  }
  for (const u of units) {
    const missing = u.needs.filter((n) => n !== SETUP_NEED && !byName.has(n))
    if (missing.length > 0) {
      return refused(
        shownOf(u),
        `unknown \`needs:\` entr(ies): ${missing.join(", ")} — a needed unit is a script under \`.orkestra/jobs/\`, \`.orkestra/processes/\` or \`.orkestra/tools/\`, or \`${SETUP_NEED}\`. Declared: ${[...byName.keys()].join(", ") || "none"}.`,
      )
    }
  }
  const needsOf = (name: string) => byName.get(name)?.needs ?? []
  for (const u of units) {
    const cycle = cycleFrom(u.name, [u.name], needsOf)
    if (cycle !== undefined) {
      return refused(
        shownOf(u),
        `\`needs:\` goes round in a circle: ${cycle.join(" → ")}. Each unit waits for the one it needs to be ready first, so none of them could ever start.`,
      )
    }
  }
  return Either.void
}
