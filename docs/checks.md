# Checks, effects and conditions

**Path:** `.orkestra/checks/<name>.sh`, and `.orkestra/.local/checks/<name>.sh` for one
person's copy, which replaces the team's script of the same name.

A check file is a shell script with a header the engine reads. An agent names it under
one of three lists, and the list decides what the exit code means:

| Listed under  | Runs                                                           | `exit 0`        | Non-zero                                                                        |
| ------------- | -------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------- |
| `checks:`     | in the worktree, after each artifact, before a person sees it  | the work passes | the work is wrong: the step goes back to the agent with the output              |
| `effects:`    | once the step's work is on the branch and a person approved it | it was done     | it could not be done: the trak stops as failed, for a person to retry           |
| `conditions:` | before a step of the agent starts, and again on an interval    | the step runs   | `1` is _not yet_, and the trak rests until the next ask; anything else gives up |

## A minimal example

```bash
#!/bin/bash
# ---
# description: Runs the unit tests. Fails when any test fails.
# timeout_seconds: 600
# ---
set -euo pipefail
exec npm test
```

## The header

The header is a YAML block written as comments: a `# ---` line after the shebang, each
field behind `# `, and a closing `# ---`. The script follows it and must not be empty.

| Key                           | Type                  | Default      | What it does                                                                                                                                                                                                                                    |
| ----------------------------- | --------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `description:`                | string                | **required** | What the script judges or does. A step's prompt tells the agent which checks will judge it and quotes this, and the app shows it when a check fails                                                                                             |
| `timeout_seconds:`            | positive number       | `60`         | Wall-clock limit. A check that runs out of time has failed                                                                                                                                                                                      |
| `asked_every_seconds:`        | number, at least `60` | none         | How often a condition is asked again while a trak waits on it. **Required** on a script named under `conditions:`, and refused on one named only under `checks:` or `effects:`                                                                  |
| `exclusive:`                  | boolean               | `false`      | Runs one at a time across every trak on this engine, queued behind any other exclusive check. For a check that already uses every core. A run in a trak's own sandbox never queues                                                              |
| `cache:`                      | boolean               | `true`       | Whether a pass may be reused. A check that passed on exactly these files, this script and this platform is not run again. Set `false` for a check whose answer depends on the network, the clock or a tool's version. Read only under `checks:` |
| `ignores_linguist_generated:` | boolean               | `false`      | Leaves the files `.gitattributes` marks `linguist-generated` out of the tree a pass is kept against, so a change to only those reuses the pass. A promise the engine cannot check: the script must not read those files                         |
| `units:`                      | string                | none         | A label for the units this check proves, such as test files, so a run skips the ones already proven on this tree. Refused on a script named under `conditions:` or `effects:`                                                                   |
| `cache_across:`               | `platform` or `os`    | `platform`   | How much of the machine a kept pass is tied to: `platform` is the OS and the architecture, `os` the OS alone                                                                                                                                    |
| `reaches:`                    | `local` or `external` | none         | Read only on `worktrees/setup.sh` and `worktrees/teardown.sh` — see [worktrees.md](worktrees.md). Refused here                                                                                                                                  |

[check-caching.md](check-caching.md) says how `cache:`, `ignores_linguist_generated:`,
`units:` and `cache_across:` decide what is skipped, and how to write a script with `units:`.

**An unknown key fails the load.** These fail with a message saying why:

| Key                 | Why                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| `model:`            | a check is a script, not an agent turn                                                                 |
| `disallowed_tools:` | a check runs whatever it likes; restrict an agent with `permission:`                                   |
| `expect_failure:`   | `exit 0` always means pass; invert the result inside the script                                        |
| `fingerprint:`      | the engine keeps no record of what a test read; a test runner that skips on one takes its own settings |

## Names

The filename, without `.sh`, is the check's name, in lowercase kebab case. Three names are
reserved: `merged` and `deployed`, which the engine answers itself, and `wait_until`.

- **`merged`** is the trak's branch having gone in, through a merged pull request or a
  merge made from the engine.
- **`deployed`** is `merged` and then `.orkestra/deploy.sh` saying the merge commit is live.
  An agent may list it only where `deploy.sh` exists — see [`deploy.sh`](#deploysh).

Orkestra ships one script, `open-pr`, which the shipped `pull-request` agent names as an
effect. A project script called `open-pr.sh` replaces it.

Where an effect fails after a write to GitHub, the screen can lead with GitHub's own lines.
An effect opts in by printing a line that names the write and its exit code, `git push exited
<n>:` or `gh <command> exited <n>:`, just above the tool's own output. Below a `git` line the
screen takes every line git marks `remote:`, `ERROR:` or `fatal:`; below a `gh` line, all of
it, and exit 4 there is gh's _authentication required_, for which the screen says to run `gh
auth login`. Output without such a line is shown as it was printed. The effect's first line
heads the failure, so make it the sentence that says what it was doing. `open-pr` does both.

## What the script is given

A script runs in the trak's worktree, with the environment the engine runs in, laid over by
whatever `worktrees/env.sh` exports. The engine adds:

| Variable                                      | What it holds                                                                                 |
| --------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `ORKESTRA_BASE_COMMIT`                        | the commit the trak's checkout was cut from                                                   |
| `ORKESTRA_PASSED_TREE`                        | the tree this check last passed on in this checkout, where it has passed                      |
| `ORKESTRA_UNITS_OUT`, `ORKESTRA_UNITS_PROVEN` | the two unit files, on a check with `units:` — see [check-caching.md](check-caching.md#units) |
| `ORKESTRA_TARGET_BRANCH`                      | for an effect, the branch a pull request goes into, where the trak's goal has a goal branch   |

An agent can run any check that has `cache: true` during its own turn, through the
`run_check` tool the engine gives it. A pass recorded that way is reused when the step
finishes, so the check does not run twice on the same files.

## Skipping test files

The engine skips a whole check on a pass, and a unit only on the tree that proved it. A
project that wants a test file skipped on a new tree when nothing it depends on changed
installs a test runner that does that itself, such as the npm package
[`@tiniestfox/skore`](https://github.com/tiniest-fox/skore), and calls it from the check.

A file in `checks/` other than a `*.sh` is not a check: the engine reads only `*.sh` there,
so a script may keep its own configuration beside it.

## `deploy.sh`

**Path:** `.orkestra/deploy.sh`, and `.orkestra/.local/deploy.sh` for one person's copy,
which replaces the team's. It answers the `deployed` condition: whether the commit a trak's
branch merged as is live. An agent may list `deployed` under `conditions:`, and a composer
may write it as a plan step's `wait_for`, only where this file exists; either fails without
it.

```bash
#!/bin/bash
# ---
# description: Whether the merge commit is serving in production.
# asked_every_seconds: 120
# ---
set -euo pipefail
live=$(curl -fsS https://example.com/version) || exit 1
[ "$live" = "$1" ] || exit 1
echo "{\"url\": \"https://example.com\", \"version\": \"$live\"}"
```

It takes the header a check takes. `description:` is required, `timeout_seconds:` defaults
to `60`, and `asked_every_seconds:` is optional here: without it the engine asks every 60
seconds. `reaches:` is refused.

### When it runs

`deployed` is `merged` first. Until the trak's branch has gone in, `deployed` answers _not
yet_ without running the script, and a pull request closed unmerged gives up. Once the branch
is in, the engine runs the script:

- **as the step that waits on it is about to start**, and again on the interval while the
  trak rests on _not yet_. The engine looks for due waits every ten seconds, so an ask may
  land up to ten seconds late. An engine restart asks a wait whose interval has passed at
  once.
- **while a merged trak's page is open in the app**, to show the deploy's status. One run
  is shared by every tab asking, and its answer is reused for 30 seconds.

### What it is given

|                   |                                                                                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$1`              | the merge commit: the merged pull request's merge commit, or the tip a merge made from the engine left. It is the only argument, and no other script takes one |
| working directory | the project root, never a trak's checkout: the merged commit is on no trak's branch, and a merged trak may have no checkout left                               |
| environment       | the engine's, laid over by what `worktrees/env.sh` exports when run in the project root — see [worktrees.md](worktrees.md)                                     |

### What its exit means

| Exit                                   | Answer   | What the engine does                                                                                     |
| -------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `0`                                    | live     | the waiting step starts                                                                                  |
| `1`                                    | not yet  | the trak rests, and the script is asked again on the interval                                            |
| no exit: timed out, or could not start | not yet  | the same as `1`. An outage is not an answer                                                              |
| anything else                          | gives up | the trak stays where it is, the engine stops asking, and a push says the wait is over. Nothing is failed |

A person can skip the wait from the app, which starts the step with `deployed` unmet.

### What it prints

The output is stderr, then stdout. **The last line that parses as a JSON object** is read for
three string fields, which the app draws beside the deploy's status: `url`, a link to what was
deployed; `version`; and `detail`. Any other field, and a field that is not a string, is
dropped. Every other line is shown as text.

### Under an external store

Where the engine keeps its store outside the project, it reads `.orkestra/` from the commit
`origin`'s default branch names rather than from the directory it started in, and
`.orkestra/.local/` is not read.

- **Without a runner**, the engine runs that commit's `deploy.sh` from the project root, as
  above.
- **With a runner**, the script runs in the project's own sandbox: `.orkestra/deploy.sh`
  in that sandbox's checkout, moved to `origin`'s default branch first, with `env.sh` run
  there before it. Of the engine's environment it is handed only the variables the runner
  file's `pass:` names, so `pass:` must name every one the script needs.
