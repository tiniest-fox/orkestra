# Worktree scripts

**Path:** `.orkestra/worktrees/setup.sh`, `teardown.sh` and `env.sh`, and the same names
under `.orkestra/.local/worktrees/`, which replace the team's.

Every trak works in its own git worktree, which holds the tracked files and nothing else.
These three scripts prepare it, clean up after it, and set the environment every command
in it runs with. All three are optional, and nothing selects them: the engine runs each at
a fixed moment.

## `setup.sh`

Prepares a new worktree — installs dependencies, creates a per-worktree database — so the
first check an agent declares fails only for reasons that have to do with the work.

```bash
#!/bin/bash
# ---
# description: Installs dependencies into a fresh worktree.
# timeout_seconds: 300
# reaches: local
# ---
set -euo pipefail
exec npm ci
```

**When it runs:** once in each new worktree, in the worktree, in the background beside the
trak's first turn. A command an agent runs in the checkout waits for setup to end. Warm
[units](jobs.md) start beside it, except one that names `setup` under
[`needs:`](jobs.md#waiting-for-setupsh), which starts once it passes. Setup runs with `ORKESTRA_UNIT` set, so a
[trigger](jobs.md#the-shim-directory) it calls runs the real command at once. A failure
stops the trak with the script's output, and leaves the worktree in place to look at. A
retry runs it again.

## `teardown.sh`

Undoes what `setup.sh` made outside the worktree — a container, a database — just before
the engine removes the worktree. It must be safe to run twice: a restart between the script
passing and the removal runs it again. A failure or a timeout keeps the worktree and the
branch, and a resume runs it again. It is skipped when the worktree is already gone.

## `env.sh`

Sets the toolchain every command runs with. The engine sources it in the directory of each
agent turn, check, effect, `setup.sh` and `teardown.sh` before that command starts, and lays
the variables it **exports** over the inherited environment.

```bash
#!/bin/bash
# ---
# description: Puts the versions mise pins on PATH.
# ---
eval "$(mise env -s bash)"
```

It runs before every command and is never cached, because a trak may change a pinned
version. A failure or a timeout fails the command it ran for, with its stderr.

Its `timeout_seconds:` counts from when the script itself starts. Under a runner, waking the
sandbox, copying files into it and installing its tools come first and do not count. A script
that has not started after 10 minutes fails the command too, with a reason that says it never
started. For a [process](processes.md), the limit on each stage of its start applies instead.

## `.orkestra/.shims/` and `.orkestra/.units/`

The engine writes these two directories in every checkout and keeps them out of git:
`.shims/` holds one executable per trigger of a [job, process or tool](jobs.md), and
`.units/` holds where each unit stands. Every turn in the checkout has `.shims/` first on
`PATH`, ahead of what `env.sh` sets, and directly after it the directories passed jobs
[named](jobs.md#naming-what-a-job-installed). **A host that runs commands in a checkout on
its own — a terminal, a sandbox's login shell — sources
`<checkout>/.orkestra/.units/path.sh`, or puts `<checkout>/.orkestra/.shims/` first on
`PATH`,** to get the same waiting; without either, a trigger runs at once whether or not
its unit is ready. Only `path.sh` adds the jobs' directories. A turn under a runner needs
neither: the engine starts the coding agent through `path.sh` in the sandbox, so the
agent's own process has that `PATH`. Claude Code writes that process `PATH` into its shell
snapshot and restores it in every command, so the host's login profile, `.bashrc` and
`BASH_ENV` cannot change the order a Claude turn sees. [jobs.md](jobs.md#the-shim-directory) describes what a shim does.

## Where a script runs: `ORKESTRA_SANDBOX`

The engine sets `ORKESTRA_SANDBOX` for all three scripts, so a script that does different
work on a developer's machine and in a sandbox can branch on it:

| Value | Where the script runs                                                                                                                    |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `1`   | In the trak's sandbox, under the project's runner — or, for `env.sh`, in the project's own sandbox when the command it serves runs there |
| `0`   | On the engine's machine — with no runner, and for a trak kept on the engine's machine although the project has one                       |

It is always `0` or `1`. An unset variable means an engine older than this contract.
`env.sh` is told where the command it serves runs, every time it is sourced.

```bash
if [ "$ORKESTRA_SANDBOX" = 1 ]; then
  ./scripts/seed-sandbox.sh
fi
```

It reaches these three scripts and a checkout's [units](jobs.md#where-a-unit-runs) — its
jobs, tool installs and processes. A check, an effect or an agent turn does not see it,
even when `env.sh` exports it: the engine strips every `ORKESTRA_*` variable from what
`env.sh` exports. A command that needs the value gets it from a variable of the project's
own, which `env.sh` sets from `ORKESTRA_SANDBOX`.

A sandbox's checkout also holds `origin`'s default branch at `refs/remotes/origin/<default>`,
with `refs/remotes/origin/HEAD` pointing at it, and the trak branch's whole history, as a
clone would. A new sandbox's checkout starts as a depth-1 clone of the trak branch,
and the engine fetches the rest just after, in the background: **a script that runs
in a new sandbox before that fetch ends — the setup script among them — sees a history cut
short and no `origin/<default>`**. The engine leaves the ref out only where `origin` has no
default branch or the fetch fails. **That ref is only as fresh as the sandbox**, so a script
that needs the current default branch, or the history, fetches it first.

## The header

All three take the header a check takes — see [checks.md](checks.md) for every key. The
keys that matter here:

| Key                | Type                  | Default      | What it does                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------ | --------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `description:`     | string                | **required** | What the script prepares                                                                                                                                                                                                                                                                                                                                                                |
| `timeout_seconds:` | positive number       | `60`         | Wall-clock limit. Raise it for an install. On `env.sh` it counts from when the script itself starts — see [`env.sh`](#envsh)                                                                                                                                                                                                                                                            |
| `reaches:`         | `local` or `external` | none         | Only on `setup.sh` and `teardown.sh`. How far the script's work goes outside the checkout, read only when traks run in sandboxes. `local` work dies with the sandbox, so a `local` setup runs again on each sandbox a trak is given and a `local` teardown is skipped. `external` work outlives it, so that setup is not repeated and that teardown runs before the sandbox is released |

`asked_every_seconds:` is refused on `setup.sh` and `teardown.sh`, which run once per
worktree. `reaches:` is refused on `env.sh`.
