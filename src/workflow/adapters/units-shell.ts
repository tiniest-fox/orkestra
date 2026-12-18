// A trak checkout's units, queued and run in this engine's memory — see `Units`. Every
// file it writes in a checkout, and every unit it runs, goes through the `Process` port in
// that checkout, so a checkout in a sandbox is handled as one on this machine is.
//
// **The shims are the contract a host relies on.** One per trigger, in
// `<checkout>/.orkestra/.shims/`, each a POSIX `sh` script that reads the status file of
// every unit listing the trigger, asks the engine to start each one where the checkout's
// `engine` file says one listens, waits for all of them, and then runs the real program: a
// tool's own install, then one in a directory a passed job named, then the next further
// down PATH. Nothing in a shim calls
// a program a project could make a trigger without passing `ORKESTRA_UNIT`, so a shim never
// waits on a shim.
//
// A run is forked on the runtime this layer was built with, as setup's is, so it outlives
// the drive that asked for it.
//
// **A unit is told where it runs** — `ORKESTRA_SANDBOX`, as setup is — and a unit whose
// `place:` names the other place is not run at all: its status reads passed, so its shims
// pass straight through, and the log says `UnitSkipped`. Both follow the checkout's place
// as `Sandboxes.placeOf` answers it when the checkout is prepared.

import { join } from "node:path"
import { Effect, Fiber, FiberMap, Layer, Option, Ref, Stream } from "effect"
import { Process, type ProcessShape } from "../../agent/ports/process.js"
import type { Check } from "../../library/types/check.js"
import type { Job } from "../../library/types/job.js"
import type { SandboxTool } from "../../library/types/tool.js"
import type { UnitOf, UnitPlace } from "../../library/types/unit.js"
import { SETUP_NEED, unitsOf } from "../../library/logic/units.js"
import { Sandboxes, type SandboxesShape } from "../../vcs/ports/sandboxes.js"
import { Events } from "../domain/event.js"
import type { TrakId } from "../domain/trak.js"
import { Checks, type ChecksShape } from "../ports/checks.js"
import { sandboxFlag } from "../ports/environment.js"
import { HostedProcesses, type HostedProcessesShape } from "../ports/hosted-processes.js"
import {
  PATH_FILE,
  PATH_VARIABLE,
  type SetupStanding,
  SHIMS_DIR,
  UNIT_VARIABLE,
  UNITS_DIR,
  type UnitCheckout,
  Units,
  type UnitsShape,
  type UnitStanding,
} from "../ports/units.js"

/** How many units run at once in one checkout. Fixed: a key for it would be one more to learn. */
export const UNITS_AT_ONCE = 2

/** One checkout this engine holds, and where each of its units stands. */
interface Held {
  readonly checkout: UnitCheckout
  /** Whether a runner's sandbox holds the checkout, as it stood when it was prepared. */
  readonly sandboxed: boolean
  readonly units: ReadonlyMap<string, UnitOf>
  readonly standing: Map<string, UnitStanding>
  /** What each failed unit printed, or why it never ran — what a unit that needs it says. */
  readonly why: Map<string, string>
  /** The failed units that setup's failure failed, directly or through a need: run again once it passes. */
  readonly bySetup: Set<string>
  /** One permit per unit, held while its status is written — see `statusSynced`. */
  readonly writing: ReadonlyMap<string, Effect.Semaphore>
  /** Names waiting for a slot, the next to start first. */
  queue: string[]
  running: number
}

/** Where a shim reaches the engine serving a trak: the unit routes' base, and the bearer. */
export interface UnitEngine {
  readonly url: string
  readonly token: string
}

export interface UnitsOptions {
  /**
   * The engine a shim asks to start a unit, for a trak; `undefined` where no engine
   * listens, and then every unit is queued as the checkout is prepared.
   */
  readonly engine?: ((trak: TrakId) => UnitEngine) | undefined
  /**
   * Where a tool installs on this machine, once per name and version across every
   * checkout. In a sandbox it installs under that sandbox's `$HOME/.orkestra/tools/`.
   */
  readonly toolsRoot: string
}

/** One word for `sh`, whatever it holds. */
const quoted = (word: string): string => `'${word.replaceAll("'", `'\\''`)}'`

/** The file under a job's own `UNITS_DIR` directory that `PATH_VARIABLE` names. */
const JOB_PATH = "path"

/**
 * A shim's text: `trigger` waits for every unit in `units`, in that order. `installed` is
 * the directory the one tool among them installs into — a shell word, since in a sandbox
 * it is under `$HOME` — and empty where none of them is a tool. The `path` files of passed
 * jobs are read as the shim runs, so one that waited sees the job that just passed.
 *
 * The units are one per line and split on newlines alone, so a name is never globbed or
 * cut at a space. The first check that finds any unit failed ends the wait with every one
 * failed by then: the command cannot succeed, and two units failing together are both shown.
 */
export const shimText = (
  trigger: string,
  units: readonly string[],
  checkout: string,
  installed: string,
): string => `#!/bin/sh
# Written by Orkestra. \`${trigger}\` waits for ${units.map((u) => `\`${u}\``).join(", ")} to be ready, then runs.
trigger=${quoted(trigger)}
pending=${quoted(units.join("\n"))}
checkout=${quoted(checkout)}
shims=${quoted(join(checkout, SHIMS_DIR))}
units=${quoted(join(checkout, UNITS_DIR))}
installed=${installed}
if [ -z "\${${UNIT_VARIABLE}:-}" ]; then
  set -f
  saved=$IFS
  IFS='
'
  waited=0
  while :; do
    left=
    failed=
    for unit in $pending; do
      status=
      [ -r "$units/$unit/status" ] && read -r status < "$units/$unit/status"
      case "$status" in
        passed) continue ;;
        failed) failed="$failed$unit
" ;;
        queued | running) ;;
        # Nobody has started it, or the engine forgot it: ask, and again each second until
        # it moves, since a request the engine never heard leaves it here for good.
        *)
          if [ -r "$units/engine" ]; then
            { read -r url; read -r token; } < "$units/engine"
            if command -v curl >/dev/null 2>&1; then
              ${UNIT_VARIABLE}=shim curl -fsS -o /dev/null -X POST -H "authorization: Bearer $token" "$url/$unit" 2>/dev/null
            elif command -v wget >/dev/null 2>&1; then
              ${UNIT_VARIABLE}=shim wget -q -O /dev/null --post-data= --header="authorization: Bearer $token" "$url/$unit" 2>/dev/null
            fi
          fi ;;
      esac
      left="$left$unit
"
    done
    if [ -n "$failed" ]; then
      for unit in $failed; do
        echo "$unit failed, so $trigger did not run:" >&2
        [ -r "$units/$unit/output" ] && while IFS= read -r line || [ -n "$line" ]; do printf '%s\\n' "$line"; done < "$units/$unit/output" >&2
      done
      exit 1
    fi
    pending=$left
    [ -n "$pending" ] || break
    if [ $((waited % 10)) -eq 0 ]; then
      for unit in $pending; do echo "waiting for $unit ($waited s so far)" >&2; done
    fi
    ${UNIT_VARIABLE}=shim sleep 1
    waited=$((waited + 1))
  done
  IFS=$saved
  set +f
fi
if [ -n "$installed" ] && [ -x "$installed/$trigger" ]; then exec "$installed/$trigger" "$@"; fi
for listed in "$units"/*/${JOB_PATH}; do
  [ -f "$listed" ] && [ -r "\${listed%/${JOB_PATH}}/status" ] || continue
  read -r status < "\${listed%/${JOB_PATH}}/status"
  [ "$status" = passed ] || continue
  # Read on descriptor 3, so a program it runs gets the shim's own stdin.
  while IFS= read -r dir <&3 || [ -n "$dir" ]; do
    case "$dir" in "") continue ;; /*) ;; *) dir="$checkout/$dir" ;; esac
    if [ -f "$dir/$trigger" ] && [ -x "$dir/$trigger" ] && ! [ "$dir/$trigger" -ef "$0" ]; then
      exec "$dir/$trigger" "$@" 3<&-
    fi
  done 3< "$listed"
done
set -f
saved=$IFS
IFS=:
for dir in $PATH; do
  [ -n "$dir" ] || dir=.
  case "$dir" in "$shims" | "$shims/") continue ;; esac
  if [ -f "$dir/$trigger" ] && [ -x "$dir/$trigger" ] && ! [ "$dir/$trigger" -ef "$0" ]; then
    IFS=$saved
    exec "$dir/$trigger" "$@"
  fi
done
echo "$trigger: not found on PATH past $shims" >&2
exit 127
`

/**
 * The file `BASH_ENV` names: bash sources it before running anything, so a shell that
 * rebuilt PATH from a profile or a snapshot finds the shim directory first again, and
 * directly after it every directory a passed job named — as a shim searches them. Each
 * appears once on PATH, however often the file is sourced.
 */
export const pathText = (checkout: string): string => {
  const shims = quoted(join(checkout, SHIMS_DIR))
  return `# Written by Orkestra: puts ${join(checkout, SHIMS_DIR)} first on PATH, then what passed jobs installed.
__ork_first=
for __ork_f in ${quoted(join(checkout, UNITS_DIR))}/*/${JOB_PATH}; do
  [ -f "$__ork_f" ] && [ -r "\${__ork_f%/${JOB_PATH}}/status" ] || continue
  read -r __ork_s < "\${__ork_f%/${JOB_PATH}}/status"
  [ "$__ork_s" = passed ] || continue
  while IFS= read -r __ork_d || [ -n "$__ork_d" ]; do
    case "$__ork_d" in "") continue ;; /*) ;; *) __ork_d=${quoted(checkout)}/"$__ork_d" ;; esac
    case "$__ork_first:" in *":$__ork_d:"*) ;; *) __ork_first="$__ork_first:$__ork_d" ;; esac
  done < "$__ork_f"
done
__ork_rest=
__ork_ifs=$IFS
IFS=:
for __ork_d in $PATH; do
  [ "$__ork_d" = ${shims} ] && continue
  case "$__ork_first:" in *":$__ork_d:"*) continue ;; esac
  __ork_rest="$__ork_rest\${__ork_rest:+:}$__ork_d"
done
IFS=$__ork_ifs
PATH=${shims}"$__ork_first\${__ork_rest:+:}$__ork_rest"
export PATH
unset __ork_d __ork_f __ork_s __ork_first __ork_rest __ork_ifs
`
}

/**
 * A tool's install, once per machine for each name and version: a lock directory per
 * tool, which a holder that died gives up, and an `.installed` mark written only once the
 * script passed. `$1` empty is a sandbox's own `$HOME/.orkestra/tools`.
 */
const INSTALL = `set -u
root=\${1:-$HOME/.orkestra/tools}
dir="$root/$2/$3"
lock="$dir.lock"
[ -f "$dir/.installed" ] && exit 0
mkdir -p "$root/$2" || exit 1
while ! mkdir "$lock" 2>/dev/null; do
  holder=
  [ -r "$lock/pid" ] && read -r holder < "$lock/pid"
  if [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; then rm -rf "$lock"; continue; fi
  sleep 1
done
echo $$ > "$lock/pid"
trap 'rm -rf "$lock"' EXIT
[ -f "$dir/.installed" ] && exit 0
rm -rf "$dir" && mkdir -p "$dir" || exit 1
bash "$4" "$dir" 2>&1 || exit $?
: > "$dir/.installed"
`

/** Files from the arguments, three at a time — path, mode, text — under the checkout. */
const LAY_OUT = `set -e
cd "$1"
shift
rm -rf ${SHIMS_DIR}
mkdir -p ${SHIMS_DIR} ${UNITS_DIR}
while [ $# -gt 0 ]; do
  mkdir -p "$(dirname "$1")"
  printf '%s' "$3" > "$1.tmp"
  chmod "$2" "$1.tmp"
  mv "$1.tmp" "$1"
  shift 3
done
`

/** One unit's status, and its output when `$3` says one is on stdin. */
const STATUS = `set -e
mkdir -p "$1"
if [ "$3" = output ]; then cat > "$1/output.tmp"; mv "$1/output.tmp" "$1/output"; fi
printf '%s\\n' "$2" > "$1/status.tmp"
mv "$1/status.tmp" "$1/status"
`

/** A job's `JOB_PATH` file, made empty under `$1`. */
const EMPTIED = `mkdir -p "$1" && : > "$1/${JOB_PATH}"`

/** `PATH_FILE` sourced with nothing else on PATH: what it puts first, as it prints. */
const FIRST_ON_PATH = `PATH=
. "$1" && printf '%s' "$PATH"`

/** A job as the check runner takes it: a script, a directory, an exit code. */
const asCheck = (job: Job): Check => ({
  name: job.name,
  description: job.description,
  timeoutSeconds: job.timeoutSeconds,
  askedEverySeconds: undefined,
  exclusive: false,
  cache: false,
  ignoresLinguistGenerated: false,
  units: undefined,
  cacheAcross: "platform",
  path: job.path,
})

interface Ran {
  readonly passed: boolean
  readonly output: string
}

/** What every function below works over: the ports, the checkouts held, and the fork. */
interface Ctx {
  readonly options: UnitsOptions
  readonly sh: ReturnType<typeof shell>
  readonly checks: ChecksShape
  readonly hosted: HostedProcessesShape
  readonly sandboxes: Option.Option<SandboxesShape>
  readonly held: Ref.Ref<ReadonlyMap<TrakId, Held>>
  /**
   * Where setup stands for each trak, as `setupMoved` or `prepare` last said. Changed under
   * the lock, except by `stop`, whose one delete needs none.
   */
  readonly setups: Map<TrakId, SetupStanding>
  /**
   * One for the whole engine, guarding `held`, `setups` and each `Held`'s queue, standings
   * and counts. **Nothing under it does I/O** — no spawn, no status write, no report, nothing
   * that waits on one: a host that remakes a stale sandbox does it inside a spawn, and calls
   * `stop` and `setupMoved` from there, so a spawn under the lock waits on a call waiting
   * for the lock, and every trak's units wait behind it. A locked section returns the
   * `Work` it decided on, and the caller does it once the lock is released.
   */
  readonly lock: Effect.Semaphore
  /**
   * How many times `stop` let go of each trak: a `prepare` that reads a different count
   * once its I/O is done was stopped meanwhile, and starts over.
   */
  readonly stops: Map<TrakId, number>
  /** The next number for a fiber key no fiber has had before — see `runOne`. */
  readonly tails: { next: number }
  readonly fibers: FiberMap.FiberMap<string>
  readonly fork: (key: string, effect: Effect.Effect<void>) => unknown
}

const keyOf = (trak: TrakId, name: string) => `${trak}\u0000${name}`

/**
 * A key for what one run of `name` left to do once it ended — see `runOne`. Never used
 * twice: forking under a key interrupts the fiber that holds it.
 */
const tailOf = (ctx: Ctx, trak: TrakId, name: string) => {
  ctx.tails.next += 1
  return `${keyOf(trak, name)}\u0000after\u0000${String(ctx.tails.next)}`
}

const inSandbox = (ctx: Ctx, cwd: string) =>
  Option.match(ctx.sandboxes, {
    onNone: () => Effect.succeed(false),
    onSome: (s) => Effect.map(s.placeOf(cwd), (place) => place !== undefined),
  })

/** Where a tool's install lands, as a shell word: under `$HOME` in a sandbox. */
const toolDir = (options: UnitsOptions, tool: SandboxTool, sandboxed: boolean): string =>
  sandboxed
    ? `"$HOME/.orkestra/tools/${tool.name}/${tool.version}"`
    : quoted(join(options.toolsRoot, tool.name, tool.version))

const statusWritten = (
  ctx: Ctx,
  cwd: string,
  name: string,
  status: UnitStanding,
  output?: string,
) =>
  ctx
    .sh(
      cwd,
      STATUS,
      [join(cwd, UNITS_DIR, name), status, output === undefined ? "" : "output"],
      output,
    )
    .pipe(
      Effect.tap((ran) =>
        ran.passed
          ? Effect.void
          : Effect.logWarning(
              `the status of the unit ${name} in ${cwd} was not written: ${ran.output}`,
            ),
      ),
    )

/** The shims, `path.sh`, the engine file and every unit's status, written at once. */
const layOut = (ctx: Ctx, h: Held, units: readonly UnitOf[]) =>
  Effect.gen(function* () {
    const { checkout, sandboxed, standing } = h
    const { cwd, trak, sources } = checkout
    const files: [string, string, string][] = []
    // One shim per trigger, naming every unit that lists it in `unitsOf`'s order. The load
    // lets at most one of them be a tool, whose installed program the shim runs.
    const shims = new Map<string, { names: string[]; installed: string }>()
    for (const u of units) {
      const tool = u.kind === "tool" ? sources.tools.get(u.name) : undefined
      for (const t of u.triggers) {
        const shim = shims.get(t) ?? { names: [], installed: "''" }
        shim.names.push(u.name)
        if (tool !== undefined) shim.installed = toolDir(ctx.options, tool, sandboxed)
        shims.set(t, shim)
      }
      files.push([`${UNITS_DIR}/${u.name}/status`, "644", `${standing.get(u.name) ?? "lazy"}\n`])
    }
    for (const [t, shim] of shims) {
      files.push([`${SHIMS_DIR}/${t}`, "755", shimText(t, shim.names, cwd, shim.installed)])
    }
    files.push([`${UNITS_DIR}/path.sh`, "644", pathText(cwd)])
    const engine = ctx.options.engine?.(trak)
    if (engine !== undefined) {
      files.push([`${UNITS_DIR}/engine`, "600", `${engine.url}\n${engine.token}\n`])
    }
    const ran = yield* ctx.sh(cwd, LAY_OUT, [cwd, ...files.flat()])
    if (!ran.passed) yield* Effect.logWarning(`the shims in ${cwd} were not written: ${ran.output}`)
  })

/** Run one unit to its end, as its kind runs. */
const run = (ctx: Ctx, h: Held, unit: UnitOf): Effect.Effect<Ran> => {
  const { cwd, trak, sources } = h.checkout
  const env = { ...sandboxFlag(h.sandboxed), [UNIT_VARIABLE]: unit.name }
  if (unit.kind === "process") {
    return ctx.hosted.start(trak, cwd, unit.name).pipe(
      Effect.map((r) => ({ passed: r.state._tag === "Running", output: r.log })),
      Effect.catchTag("UnknownProcess", (e) =>
        Effect.succeed({
          passed: false,
          output: `no process \`${e.name}\` is declared here${e.reason === undefined ? "" : `: ${e.reason}`}`,
        }),
      ),
    )
  }
  if (unit.kind === "job") {
    const job = sources.jobs.get(unit.name)
    if (job === undefined) return Effect.succeed({ passed: false, output: "not declared" })
    const own = join(cwd, UNITS_DIR, unit.name)
    const named = { ...env, [PATH_VARIABLE]: join(own, JOB_PATH) }
    // Emptied first, so a run that names nothing leaves nothing from the run before it.
    return ctx.sh(cwd, EMPTIED, [own]).pipe(
      Effect.flatMap((emptied) =>
        emptied.passed
          ? Effect.map(ctx.checks.run(asCheck(job), cwd, undefined, [], undefined, named), (o) => ({
              passed: o.passed,
              output: o.output,
            }))
          : Effect.succeed({
              passed: false,
              output: `${PATH_VARIABLE} was not emptied: ${emptied.output}`,
            }),
      ),
    )
  }
  const tool = sources.tools.get(unit.name)
  if (tool === undefined) return Effect.succeed({ passed: false, output: "not declared" })
  return ctx.sh(
    cwd,
    INSTALL,
    [h.sandboxed ? "" : ctx.options.toolsRoot, tool.name, tool.version, tool.path],
    undefined,
    env,
  )
}

/** Where a need of a unit in `h` stands: a unit's own standing, or setup's for `SETUP_NEED`. */
const needStanding = (ctx: Ctx, h: Held, need: string): UnitStanding | undefined => {
  if (need !== SETUP_NEED) return h.standing.get(need)
  const setup = ctx.setups.get(h.checkout.trak)
  return setup === undefined || setup.at === "running" ? "queued" : setup.at
}

/** Why the queued unit `name` cannot run because a need failed, or nothing. */
const failedNeed = (ctx: Ctx, h: Held, name: string): string | undefined => {
  const failed = (h.units.get(name)?.needs ?? []).find((d) => needStanding(ctx, h, d) === "failed")
  if (failed === undefined) return undefined
  if (failed !== SETUP_NEED) {
    if (h.bySetup.has(failed)) h.bySetup.add(name)
    return `${name} needs ${failed}, which failed:\n${h.why.get(failed) ?? ""}`
  }
  h.bySetup.add(name)
  const setup = ctx.setups.get(h.checkout.trak)
  const output = setup?.at === "failed" ? setup.output : ""
  return `${name} waits for setup.sh, which failed:\n${output}`
}

/** One status a locked section decided on, written once the lock is released. */
interface Write {
  readonly name: string
  readonly status: UnitStanding
  readonly output?: string | undefined
}

/** What a locked section decided: the statuses to write, and the units to start. */
interface Work {
  readonly writes: readonly Write[]
  readonly starts: readonly string[]
}

/**
 * Fail every queued unit whose need failed, with the reason it is not run — again until
 * none is left, since a unit failed here can fail one earlier in the queue that needs it.
 */
const failBehind = (ctx: Ctx, h: Held): Write[] => {
  const writes: Write[] = []
  let failing = true
  while (failing) {
    failing = false
    for (const n of h.queue) {
      const why = failedNeed(ctx, h, n)
      if (why === undefined) continue
      failing = true
      h.queue = h.queue.filter((q) => q !== n)
      h.standing.set(n, "failed")
      h.why.set(n, why)
      writes.push({ name: n, status: "failed", output: why.endsWith("\n") ? why : `${why}\n` })
    }
  }
  return writes
}

/** Take what can start off the queue, in order, up to the limit, as running. Under the lock. */
const started = (ctx: Ctx, h: Held): Work => {
  const writes: Write[] = []
  const starts: string[] = []
  for (;;) {
    writes.push(...failBehind(ctx, h))
    if (h.running >= UNITS_AT_ONCE) break
    const next = h.queue.find((n) =>
      (h.units.get(n)?.needs ?? []).every((d) => needStanding(ctx, h, d) === "passed"),
    )
    if (next === undefined) break
    h.queue = h.queue.filter((n) => n !== next)
    h.standing.set(next, "running")
    h.running += 1
    starts.push(next)
  }
  return { writes, starts }
}

/** `effect` once every other status write for the unit `name` has ended. */
const oneAtATime = <A>(h: Held, name: string, effect: Effect.Effect<A>) => {
  const writing = h.writing.get(name)
  return writing === undefined ? effect : writing.withPermits(1)(effect)
}

/**
 * `status` written for `name`, unless the unit stands elsewhere by now. A standing moves
 * under the lock and its status is written after the lock is released, so two calls can
 * issue one unit's writes out of order — `queued` after `running`. One write at a time per
 * unit, each skipped once the unit has moved on, leaves the file at the unit's standing.
 */
const statusSynced = (ctx: Ctx, h: Held, { name, status, output }: Write) =>
  oneAtATime(
    h,
    name,
    Effect.suspend(() =>
      h.standing.get(name) === status
        ? Effect.asVoid(statusWritten(ctx, h.checkout.cwd, name, status, output))
        : Effect.void,
    ),
  )

/** Whether `h` is still what this engine holds for `trak`: `stop`, which takes no lock, lets go. */
const stillHeld = (ctx: Ctx, trak: TrakId, h: Held) =>
  Effect.map(Ref.get(ctx.held), (all) => all.get(trak) === h)

/**
 * A locked section's work, done once the lock is released: every status written, then each
 * unit started in turn — its `running` status written before its run is forked, so a shim
 * never reads an older one while it runs, and each a status write ahead of the next.
 *
 * Each start is one uninterruptible step: the lock already counts the unit as running, so
 * a start cut off between its write and its fork holds a slot nothing ever gives back.
 */
const carriedOut = (ctx: Ctx, trak: TrakId, h: Held, work: Work) =>
  Effect.gen(function* () {
    for (const w of work.writes) yield* statusSynced(ctx, h, w)
    for (const name of work.starts) {
      const begun = yield* Effect.uninterruptible(
        Effect.gen(function* () {
          if (!(yield* stillHeld(ctx, trak, h))) return false
          yield* statusSynced(ctx, h, { name, status: "running" })
          ctx.fork(keyOf(trak, name), runOne(ctx, trak, h, name))
          return true
        }),
      )
      if (!begun) return
    }
  })

/** One unit run, its status and log written, then the next started in its slot. */
const runOne = (ctx: Ctx, trak: TrakId, h: Held, name: string): Effect.Effect<void> =>
  Effect.gen(function* () {
    const unit = h.units.get(name)
    if (unit === undefined) return
    // A process keeps its own state, in memory: it is restarted and reaped, so a run-once
    // record on the log would say something untrue of it the next time it went down.
    const logged = unit.kind !== "process"
    if (logged) yield* h.checkout.report(Events.unitStarted(name))
    const ran = yield* run(ctx, h, unit)
    const status = ran.passed ? "passed" : "failed"
    // Written while the unit still stands `running`, so not skipped as `statusSynced`
    // would: nothing else moves a running unit, and the file says the end before the
    // standing does, so a unit that needs this one never starts ahead of its file.
    yield* oneAtATime(h, name, statusWritten(ctx, h.checkout.cwd, name, status, ran.output))
    if (logged) {
      yield* h.checkout.report(
        ran.passed ? Events.unitPassed(name) : Events.unitFailed(name, ran.output),
      )
    }
    const next = yield* ctx.lock.withPermits(1)(
      Effect.map(Ref.get(ctx.held), (all) => {
        h.standing.set(name, status)
        if (!ran.passed) h.why.set(name, ran.output)
        h.running -= 1
        const now = all.get(trak)
        return now === undefined ? undefined : { now, work: started(ctx, now) }
      }),
    )
    // In a fiber of its own, under a key of its own: once this unit stands finished it can
    // be asked for again and its run forked under this fiber's key, and a second end of it
    // forks a second tail — either would interrupt this one with its starts half done.
    if (next !== undefined) {
      ctx.fork(tailOf(ctx, trak, name), carriedOut(ctx, trak, next.now, next.work))
    }
  })

/** `name` and what it needs that is not ready, needs first, with no repeats. */
const closure = (h: Held, name: string, into: string[] = []): string[] => {
  if (into.includes(name)) return into
  const standing = h.standing.get(name)
  if (standing === "passed" || standing === "running") return into
  for (const d of h.units.get(name)?.needs ?? []) {
    if (d !== SETUP_NEED) closure(h, d, into)
  }
  into.push(name)
  return into
}

/**
 * Whether the checkout holds no `UNITS_DIR`: made again since its units last ran, as no
 * remake carries a directory git ignores. A checkout that could not be asked is taken as
 * kept, so a failed spawn does not run every job a second time.
 */
const stateGone = (ctx: Ctx, cwd: string) =>
  Effect.map(
    ctx.sh(cwd, 'if [ -d "$1" ]; then echo kept; else echo gone; fi', [UNITS_DIR]),
    (ran) => ran.passed && ran.output.trim() === "gone",
  )

/** A checkout's `Held`, before anything is started in it. */
const heldFor = (
  ctx: Ctx,
  checkout: UnitCheckout,
  units: readonly UnitOf[],
  remade: boolean,
  sandboxed: boolean,
) =>
  Effect.gen(function* () {
    const passed = remade ? new Set<string>() : checkout.passed
    // With nobody listening for a shim's request, a lazy unit would never start.
    const listening = ctx.options.engine !== undefined
    const starting = [
      ...units.filter((u) => u.warm),
      ...(listening ? [] : units.filter((u) => !u.warm)),
    ]
    const here: UnitPlace = sandboxed ? "sandbox" : "host"
    // Standing as passed, so nothing queues it, a unit that needs it starts, and its
    // shims pass straight through — but never added to the log's passes.
    const skipped = units.filter((u) => u.place !== undefined && u.place !== here)
    // A `priority: true` unit and its needs take the first slots; among themselves, and
    // among the rest, units keep the order above.
    const startsNow = [
      ...starting.filter((u) => u.priority),
      ...starting.filter((u) => !u.priority),
    ]
    const writing = yield* Effect.forEach(units, (u) =>
      Effect.map(Effect.makeSemaphore(1), (s) => [u.name, s] as const),
    )
    const h: Held = {
      checkout,
      sandboxed,
      units: new Map(units.map((u) => [u.name, u])),
      standing: new Map(
        units.map((u) => [u.name, passed.has(u.name) || skipped.includes(u) ? "passed" : "lazy"]),
      ),
      why: new Map(),
      bySetup: new Set(),
      writing: new Map(writing),
      queue: [],
      running: 0,
    }
    for (const u of startsNow) closure(h, u.name, h.queue)
    for (const n of h.queue) h.standing.set(n, "queued")
    return { h, skipped }
  })

/** The `Held` for `checkout` already, where one is. */
const heldAlready = (ctx: Ctx, checkout: UnitCheckout) =>
  Effect.map(Ref.get(ctx.held), (all) => {
    const known = all.get(checkout.trak)
    return known !== undefined && known.checkout.cwd === checkout.cwd ? known : undefined
  })

/**
 * Every spawn — asking the checkout, laying out its files, reporting — runs with the lock
 * released, so a spawn that remakes a sandbox can `stop` and `setupMoved` this trak.
 */
const prepare =
  (ctx: Ctx): UnitsShape["prepare"] =>
  (checkout) =>
    preparedOnce(ctx, checkout, false)

/**
 * One try at `prepare`. A `stop` while its spawns ran is either a sandbox remade under it
 * or the trak let go, so nothing it built is kept: it starts over, and takes the checkout as
 * remade — the remake may have come during `layOut`, which wrote `UNITS_DIR` into the new
 * sandbox, so asking `stateGone` again would find it kept.
 */
const preparedOnce = (ctx: Ctx, checkout: UnitCheckout, stopped: boolean): Effect.Effect<void> =>
  Effect.gen(function* () {
    const { trak } = checkout
    const fresh = yield* ctx.lock.withPermits(1)(
      Effect.map(heldAlready(ctx, checkout), (known) => {
        if (known !== undefined) return undefined
        if (!ctx.setups.has(trak)) ctx.setups.set(trak, checkout.setup)
        return { stops: ctx.stops.get(trak) ?? 0 }
      }),
    )
    const units = unitsOf(checkout.sources)
    if (fresh === undefined || units.length === 0) return
    const remade = checkout.passed.size > 0 && (stopped || (yield* stateGone(ctx, checkout.cwd)))
    const sandboxed = yield* inSandbox(ctx, checkout.cwd)
    const { h, skipped } = yield* heldFor(ctx, checkout, units, remade, sandboxed)
    yield* layOut(ctx, h, units)
    // Another `prepare` of this checkout may have held it while this one laid out.
    const installed = yield* ctx.lock.withPermits(1)(
      Effect.gen(function* () {
        if ((ctx.stops.get(trak) ?? 0) !== fresh.stops) return { again: true as const }
        const known = yield* heldAlready(ctx, checkout)
        if (known !== undefined) return { known }
        yield* Ref.update(ctx.held, (all) => new Map(all).set(trak, h))
        return { work: started(ctx, h) }
      }),
    )
    if ("again" in installed) return yield* preparedOnce(ctx, checkout, true)
    if ("known" in installed) {
      // This layout's statuses may have landed over the one held: write its own again.
      const { known } = installed
      for (const [name, status] of known.standing) yield* statusSynced(ctx, known, { name, status })
      return
    }
    if (remade) yield* checkout.report(Events.checkoutRemade())
    const elsewhere: UnitPlace = sandboxed ? "host" : "sandbox"
    for (const u of skipped) yield* checkout.report(Events.unitSkipped(u.name, elsewhere))
    yield* carriedOut(ctx, trak, h, installed.work)
  })

const request =
  (ctx: Ctx): UnitsShape["request"] =>
  (trak, name) =>
    Effect.gen(function* () {
      const asked = yield* ctx.lock.withPermits(1)(
        Effect.map(Ref.get(ctx.held), (all) => {
          const h = all.get(trak)
          if (h === undefined) return "notPrepared" as const
          if (!h.units.has(name)) return "unknown" as const
          const ahead = closure(h, name)
          h.queue = [...ahead, ...h.queue.filter((n) => !ahead.includes(n))]
          const queued = ahead.filter((n) => h.standing.get(n) !== "queued")
          for (const n of queued) h.standing.set(n, "queued")
          const work = started(ctx, h)
          const writes = queued.map((n): Write => ({ name: n, status: "queued" }))
          return { h, work: { writes: [...writes, ...work.writes], starts: work.starts } }
        }),
      )
      if (typeof asked === "string") return asked
      yield* carriedOut(ctx, trak, asked.h, asked.work)
      return "queued" as const
    })

const standings =
  (ctx: Ctx): UnitsShape["standings"] =>
  (trak) =>
    Effect.map(Ref.get(ctx.held), (all) => {
      const h = all.get(trak)
      return h === undefined ? undefined : new Map(h.standing)
    })

/**
 * Read only on this machine: in a sandbox a spawn's PATH is the sandbox's own, which
 * `PATH_FILE` reorders through `BASH_ENV`. Where the file cannot be read, the shim
 * directory alone.
 */
const firstOnPath =
  (ctx: Ctx): UnitsShape["firstOnPath"] =>
  (cwd) =>
    Effect.gen(function* () {
      const shims = join(cwd, SHIMS_DIR)
      if (yield* inSandbox(ctx, cwd)) return [shims]
      const ran = yield* ctx.sh(cwd, FIRST_ON_PATH, [join(cwd, PATH_FILE)])
      const dirs = ran.output.split(":").filter((d) => d !== "")
      return ran.passed && dirs[0] === shims ? dirs : [shims]
    })

/**
 * Queue again, at the back, every unit setup's failure failed, with what each needs: the
 * statuses to write for them. Under the lock.
 */
const behindSetupAgain = (h: Held): Write[] => {
  // A unit asked for again since, and queued, stays where it is.
  const again = [...h.units.keys()].filter(
    (n) => h.bySetup.has(n) && h.standing.get(n) === "failed",
  )
  h.bySetup.clear()
  for (const n of again) {
    h.standing.set(n, "lazy")
    h.why.delete(n)
  }
  const ahead: string[] = []
  for (const n of again) closure(h, n, ahead)
  const added = ahead.filter((n) => !h.queue.includes(n))
  h.queue = [...h.queue, ...added]
  for (const n of added) h.standing.set(n, "queued")
  return added.map((n) => ({ name: n, status: "queued" }))
}

const setupMoved =
  (ctx: Ctx): UnitsShape["setupMoved"] =>
  (trak, setup) =>
    Effect.gen(function* () {
      const moved = yield* ctx.lock.withPermits(1)(
        Effect.map(Ref.get(ctx.held), (all) => {
          ctx.setups.set(trak, setup)
          const h = all.get(trak)
          if (h === undefined) return undefined
          const again = setup.at === "passed" ? behindSetupAgain(h) : []
          const work = started(ctx, h)
          return { h, work: { writes: [...again, ...work.writes], starts: work.starts } }
        }),
      )
      if (moved !== undefined) yield* carriedOut(ctx, trak, moved.h, moved.work)
    })

/**
 * Takes no lock, and waits for no fiber to end: a host that remakes a sandbox calls it from
 * inside a spawn, which another call — or the very fiber it interrupts — may be waiting on.
 */
const stop =
  (ctx: Ctx): UnitsShape["stop"] =>
  (trak) =>
    Effect.gen(function* () {
      yield* Effect.sync(() => {
        ctx.setups.delete(trak)
        ctx.stops.set(trak, (ctx.stops.get(trak) ?? 0) + 1)
      })
      yield* Ref.update(ctx.held, (all) => {
        const left = new Map(all)
        left.delete(trak)
        return left
      })
      // Every unit's run and every tail, whatever key it was given.
      const ours = keyOf(trak, "")
      const fibers = [...ctx.fibers].filter(([key]) => key.startsWith(ours))
      yield* Effect.forEach(fibers, ([, fiber]) => Fiber.interruptFork(fiber), { discard: true })
    })

export const ShellUnitsLayer = (
  options: UnitsOptions,
): Layer.Layer<Units, never, Process | Checks | HostedProcesses> =>
  Layer.scoped(
    Units,
    Effect.gen(function* () {
      const fibers = yield* FiberMap.make<string>()
      const ctx: Ctx = {
        options,
        sh: shell(yield* Process),
        checks: yield* Checks,
        hosted: yield* HostedProcesses,
        sandboxes: yield* Effect.serviceOption(Sandboxes),
        held: yield* Ref.make<ReadonlyMap<TrakId, Held>>(new Map()),
        setups: new Map(),
        lock: yield* Effect.makeSemaphore(1),
        stops: new Map(),
        tails: { next: 0 },
        fibers,
        fork: yield* FiberMap.runtime(fibers)(),
      }
      return {
        prepare: prepare(ctx),
        request: request(ctx),
        standings: standings(ctx),
        firstOnPath: firstOnPath(ctx),
        setupMoved: setupMoved(ctx),
        stop: stop(ctx),
      } satisfies UnitsShape
    }),
  )

/**
 * Run `script` under `sh` in `cwd` to its end: whether it exited 0, and what it printed.
 * Every spawn carries `UNIT_VARIABLE`, so nothing it runs waits on a shim.
 */
const shell =
  (proc: ProcessShape) =>
  (
    cwd: string,
    script: string,
    args: readonly string[],
    stdin?: string,
    env: Readonly<Record<string, string>> = { [UNIT_VARIABLE]: "orkestra" },
  ): Effect.Effect<Ran> =>
    Effect.scoped(
      Effect.gen(function* () {
        const spawned = yield* proc.spawn({
          command: "sh",
          args: ["-c", script, "sh", ...args],
          cwd,
          env,
          stdin,
          holdStdin: false,
        })
        const lines = yield* Stream.runCollect(spawned.lines)
        const exited = yield* spawned.exited
        const printed = [...lines].join("\n")
        return {
          passed: exited.code === 0,
          output: [printed, exited.stderr.trim()].filter((s) => s !== "").join("\n"),
        }
      }),
    ).pipe(Effect.catchAll((e) => Effect.succeed({ passed: false, output: e.reason })))
