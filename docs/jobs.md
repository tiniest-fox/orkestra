# Jobs

**Path:** `.orkestra/jobs/<name>.sh`, and `.orkestra/.local/jobs/<name>.sh` for one
person's copy, which replaces the team's script of the same name.

A job is work a checkout needs done once before some commands in it are any use: a
database migrated and seeded, a language runtime installed, a cache warmed. The job runs
in the trak's checkout and is done when it exits 0. Nothing waits for a job except the
commands that name it under `triggers:`, so everything else in the checkout runs at once.

Jobs, [processes](processes.md) and [tools](tools.md) are all **units**: something a
checkout gets ready, either **warm** — started as soon as the checkout is made — or
**lazy** — started on the first call of one of its triggers.

## A minimal example

```bash
#!/bin/bash
# ---
# description: Creates and seeds this checkout's database.
# triggers: [psql, rails]
# needs: [ruby]
# ---
set -euo pipefail
createdb "app_$(basename "$PWD")"
bin/rails db:setup
```

Until the job passes, a turn or a check that runs `psql` or `rails` in the checkout waits
for it, and then runs the real command. `rg`, `git` and `ls` never wait.

## The header

The same comment block a [check](checks.md#the-header) uses: a `# ---` line after the
shebang, each field behind `# `, and a closing `# ---`. The script follows it and must not
be empty.

| Key                | Type                  | Default      | What it does                                                                                                                                                                                                                                   |
| ------------------ | --------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `description:`     | string                | **required** | What the job prepares                                                                                                                                                                                                                          |
| `triggers:`        | list of command names | `[]`         | The commands that wait for this job. Each is a name a shell runs, with no path: letters, digits, `.`, `_`, `+` and `-`. Several units may list the same trigger, and a call of it waits for all of them                                                |
| `warm:`            | boolean               | `true`       | Whether the job starts as soon as the checkout is made. `false` starts it on the first call of a trigger. A job with no triggers and `warm: false` runs only where another unit `needs:` it                                                    |
| `priority:`        | boolean               | `false`      | Whether the job, with the units it `needs:`, queues ahead of the other units that start as the checkout is made. See [What the engine does with it](#what-the-engine-does-with-it)                                                             |
| `needs:`           | list of unit names    | `[]`         | Jobs, processes or tools that must be ready first, or `setup` — see [Waiting for setup.sh](#waiting-for-setupsh). Starting this job starts them; a trigger of this job waits for them too. A name no file declares, or a cycle, fails the load |
| `timeout_seconds:` | positive number       | `1800`       | Wall-clock limit. A job past it is killed and has failed                                                                                                                                                                                       |
| `place:`           | `sandbox` or `host`   | both         | The one place the job applies in — see [Where a unit runs](#where-a-unit-runs). Any other value fails the load                                                                                                                                 |

**An unknown key fails the load.** These fail with a message saying why:

| Key                    | Why                                                                 |
| ---------------------- | ------------------------------------------------------------------- |
| `ready_seconds:`       | a job is ready when it exits 0, so there is no port to wait for     |
| `asked_every_seconds:` | a job runs once in a checkout                                       |
| `start:`               | `warm:` says whether a job starts with the checkout or on a trigger |

## Names

The filename, without `.sh`, is the job's name, in lowercase kebab case. Another unit's
`needs:` names it by that name. A name is unique across jobs, processes and tools, and
none of them may be `setup`, which `needs:` reserves.

## What the engine does with it

- **It runs each job once per checkout.** A job that passed is not run again in that
  checkout, across engine restarts, until the checkout is made again. The engine tells a
  checkout that was made again by the missing `.orkestra/.units/`, and records it on the
  trak's log as `CheckoutRemade`. A job that failed runs again on the next call of a
  trigger.
- **It runs at most two units at a time in one checkout**, jobs, processes and tool
  installs together, in the order they were queued. Warm units queue as the checkout is
  made, each after the units it needs: jobs, then processes, then tools, each kind in name
  order.
- **A `priority: true` unit queues first** as the checkout is made, with the units it
  needs, so it takes one of the first free slots ahead of every other warm unit. It does
  not stop a unit that has already started, and the limit of two stays. Several priority
  units keep the order above among themselves. On a lazy unit the key changes nothing
  while an engine listens for a shim.
- **A unit somebody is waiting for goes to the head of the queue**, with its needs, so it
  takes the next free slot ahead of warm units that have not started, priority units
  included.
- **With no engine listening for a shim**, every unit, lazy ones too, queues as the
  checkout is made, and a trigger waits for its unit as usual.
- **The trak's log records each run** as `UnitStarted`, then `UnitPassed` or
  `UnitFailed` with the job's output. A failure does not stop the trak; the command that
  waited fails instead.
- **A job runs with `ORKESTRA_UNIT` set**, so a trigger it calls runs the real command
  rather than waiting on a unit, and with `ORKESTRA_SANDBOX` saying where it runs.
- **A job runs with `ORKESTRA_PATH` set**, naming a file the engine empties before each
  run — see [Naming what a job installed](#naming-what-a-job-installed).

## Naming what a job installed

A job that installs programs into a directory of its own, such as a pinned language
runtime, appends that directory to the file `ORKESTRA_PATH` names, one per line. A
relative line is taken against the checkout.

```bash
#!/bin/bash
# ---
# description: Installs the Ruby that .ruby-version pins.
# triggers: [ruby, bundle]
# ---
set -euo pipefail
version="$(cat .ruby-version)"
./scripts/install-ruby.sh "$version"
echo "/opt/hostedtoolcache/Ruby/$version/x64/bin" >> "$ORKESTRA_PATH"
```

Once the job has passed, its directories come before the rest of `PATH` in two places:

- **Every shim in the checkout** searches them before it walks `PATH`, whichever unit the
  shim belongs to. A shim reads them when it runs, so one that waited for the job finds
  what the job just installed.
- **Every turn and check that starts afterward** has them on `PATH` directly after the
  shim directory, on this machine and under a runner. A turn or check that started before
  the job passed is not promised them on `PATH`; its shims still find them.

The directories of a job that failed are never used. A job that runs again starts from an
empty file, and a checkout made again has none, so nothing an earlier run named is left.

## Where a unit runs

A job's run, a tool's install and a process's run are each told where the checkout is, in
`ORKESTRA_SANDBOX` — the same variable, with the same values, that
[`setup.sh`](worktrees.md#where-a-script-runs-orkestra_sandbox) gets:

| Value | Where the unit runs                                                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------ |
| `1`   | In the trak's sandbox, under the project's runner                                                                  |
| `0`   | On the engine's machine — with no runner, and for a trak kept on the engine's machine although the project has one |

Read the variable rather than judging the place from the checkout: a tool missing from
`PATH`, or a checkout that is its own clone rather than a linked git worktree, can hold in
either place.

A unit that applies in only one place names it under `place:` — `sandbox` for a checkout
under the project's runner, `host` for one on the engine's machine. Without the key a unit
applies in both. **In the other place the engine does not run the unit**:

- its status reads `passed` from the start, so a call of one of its triggers runs the real
  command at once, and a unit that `needs:` it does not wait for it;
- the trak's log records `UnitSkipped`, naming the unit and the place it is limited to,
  and never `UnitStarted`;
- the engine judges the place again each time it prepares the checkout, so a skip is never
  carried over as a pass.

**`place:` limits only the engine's own warm start of a unit.** Because the unit reads
`passed` from the start, a trigger runs the real command instead of starting it, and a job
or tool that `needs:` it runs without it. A [process](processes.md) limited to the other
place still starts there in two cases:

- something names it — a person's press, a turn's `start_process` or an agent's
  `processes:`;
- a process that `needs:` it starts, whether by name, as a warm unit or on a trigger. The
  process that needs it starts every process it needs, whatever their `place:`.

```bash
#!/bin/bash
# ---
# description: Installs the toolchain mise manages on a developer's machine.
# place: host
# triggers: [ruby]
# ---
mise install
```

## Waiting for setup.sh

A unit starts beside [`setup.sh`](worktrees.md#setupsh), not after it. A job, process or
tool that reads something setup writes — a `.env.test`, an installed dependency — names
`setup` under `needs:` and starts only once setup has passed in the checkout:

```bash
# needs: [setup]
```

- **Setup failed:** the unit does not run, and fails. A trigger of it exits 1 and prints
  that the unit waits for `setup.sh`, which failed, then setup's output. A unit that needs
  it fails the same way.
- **A retry of setup passes:** every unit setup's failure failed is queued again at once,
  warm or not, with no trigger called.
- **No `setup.sh`, or one with `reaches: external` that a new sandbox does not run
  again:** `setup` counts as passed.

A unit that needs a unit which needs `setup` waits for setup through it.

## Checking units during a turn

A turn is handed two tools for units on its `orkestra-trak` server. Neither changes what the
engine has loaded or runs: nothing is reloaded, no shim is written, and no unit is queued
or stopped.

- **`units_status`** lists every job, process and tool the engine runs for the trak, each
  with its kind, where it stands in the checkout — not started, queued, running, ready or
  failed — and its triggers, whether it starts warm, and its needs. These are the
  project's units as the engine loaded them, not the checkout's: a process the checkout
  declares for itself is in `process_status` instead.
- **`check_units`** reads the checkout's own `.orkestra/jobs/`, `.orkestra/processes/` and
  `.orkestra/tools/` as one set, by the rules the project's load uses, and answers every
  problem at once, each with its file: a header that does not parse, a name two files
  declare, a trigger two units claim, a `needs:` entry nothing declares, or a `needs:`
  cycle. A job or tool a turn writes there runs only once the branch merges, so this is how
  a turn learns before then that it would not load. The project's own load reports every
  problem too, the first on its first line.

## The shim directory

The engine writes one executable per trigger into `<checkout>/.orkestra/.shims/`, a
**shim**, which waits for every unit that lists the trigger, and puts that directory first
on `PATH` for every turn in the checkout, with the directories passed jobs named directly
after it. A turn's coding agent is started by sourcing `.orkestra/.units/path.sh`, so the
agent's own process has that `PATH`, on this machine and under a runner. Turns, checks and
effects also get `BASH_ENV` naming `path.sh`, which bash sources before each command, to the
same end. The engine keeps both directories out of git.

A shim is a POSIX `sh` script. When it runs, it:

1. runs the real command at once when `ORKESTRA_UNIT` is set, or when every unit's status
   is `passed`;
2. otherwise checks each unit's `.orkestra/.units/<unit>/status` once a second, and every
   ten seconds prints `waiting for <unit> (<n> s so far)` on stderr for each unit not yet
   `passed`;
3. while a unit's status is `lazy` or missing, asks the engine to start that unit each
   second, through the trak's own address, with `curl` or else `wget`, so a request the
   engine never heard is made again;
4. as soon as any unit is `failed`, prints the output of every unit failed by then, each
   from `.orkestra/.units/<unit>/output` after a line naming it, on stderr, and exits 1;
5. once every unit is `passed`, runs the first program of the same name it finds, with the
   same arguments: in a [tool's](tools.md) install directory, when a tool is among the
   units; then in the directories every passed job named, job by job in name order; then on
   `PATH` past the shim directory. It exits 127 when there is none.

A script started through a `#!/usr/bin/env <trigger>` shebang goes through the shim the
same way. A coding agent's shell rebuilds `PATH`: Claude Code's restores the `PATH` its
process started with, after `BASH_ENV` runs, and Codex's puts a directory of its own first,
which `BASH_ENV` reorders. A host that runs commands in the checkout some other way sources
`.orkestra/.units/path.sh`, or puts `.orkestra/.shims/` first on `PATH` itself and goes
without the jobs' directories.
`setup.sh` and `teardown.sh` run with `ORKESTRA_UNIT` set and never wait.
