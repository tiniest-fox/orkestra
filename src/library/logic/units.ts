// logic: jobs, processes and tools seen as one set of units — the rules that hold across
// the three kinds, and the one list the scheduler and the shim writer read.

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

/**
 * Every break of the rules that hold across the three kinds: one name space, none of them
 * `SETUP_NEED`, at most one tool for each trigger, every name under `needs:` declared or
 * `SETUP_NEED`, and no `needs:` that comes back round.
 * Empty where they hold. `shown` is the file a person would open for a unit, which each
 * problem names. `unparsed` are names a file declares whose header could not be read: a
 * need naming one is not called unknown, since that file's own problem says what is wrong.
 * A cycle is reported once, at the first unit on it.
 */
export const unitProblems = (
  src: UnitSources,
  shown: (kind: UnitKind, name: string) => string | undefined,
  unparsed: ReadonlySet<string> = new Set(),
): readonly LoadFailed[] => {
  const units = unitsOf(src)
  const shownOf = (u: UnitOf): string => shown(u.kind, u.name) ?? `${DIRS[u.kind]}/${u.name}.sh`
  const problems: LoadFailed[] = []
  const refused = (u: UnitOf, reason: string) =>
    problems.push(new LoadFailed({ path: shownOf(u), reason }))
  const byName = new Map<string, UnitOf>()
  const toolOf = new Map<string, UnitOf>()
  for (const u of units) {
    if (u.name === SETUP_NEED) {
      refused(
        u,
        `\`${SETUP_NEED}\` cannot be a ${u.kind} name — \`needs: [${SETUP_NEED}]\` waits for \`.orkestra/worktrees/setup.sh\` to pass. Rename the file.`,
      )
      continue
    }
    const taken = byName.get(u.name)
    if (taken !== undefined) {
      refused(
        u,
        `\`${u.name}\` is also declared as a ${taken.kind} (${shownOf(taken)}). A unit's \`needs:\` names another by its filename alone, so a job, a process and a tool cannot share one.`,
      )
      continue
    }
    byName.set(u.name, u)
    if (u.kind !== "tool") continue
    for (const t of u.triggers) {
      const other = toolOf.get(t)
      if (other !== undefined) {
        refused(
          u,
          `\`triggers:\` names \`${t}\`, which the tool \`${other.name}\` (${shownOf(other)}) also triggers. Each tool installs its own program under that name, and a call of \`${t}\` can run only one of them.`,
        )
      } else toolOf.set(t, u)
    }
  }
  for (const u of byName.values()) {
    const missing = u.needs.filter((n) => n !== SETUP_NEED && !byName.has(n) && !unparsed.has(n))
    if (missing.length > 0) {
      refused(
        u,
        `unknown \`needs:\` entr(ies): ${missing.join(", ")} — a needed unit is a script under \`.orkestra/jobs/\`, \`.orkestra/processes/\` or \`.orkestra/tools/\`, or \`${SETUP_NEED}\`. Declared: ${[...byName.keys()].join(", ") || "none"}.`,
      )
    }
  }
  const needsOf = (name: string) => byName.get(name)?.needs ?? []
  const onCycle = new Set<string>()
  for (const u of byName.values()) {
    if (onCycle.has(u.name)) continue
    const cycle = cycleFrom(u.name, [u.name], needsOf)
    if (cycle === undefined) continue
    for (const n of cycle) onCycle.add(n)
    refused(
      u,
      `\`needs:\` goes round in a circle: ${cycle.join(" → ")}. Each unit waits for the one it needs to be ready first, so none of them could ever start.`,
    )
  }
  return problems
}
