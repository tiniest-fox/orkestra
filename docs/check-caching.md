# Check caching

How the engine avoids running a check, or part of one, that has already answered. It
applies only to scripts named under an agent's `checks:`; an effect or a condition runs
every time. Every header key named here is listed in [checks.md](checks.md).

Two records do the skipping, the second finer than the first:

| Record | Kept under | Skips | Set up with |
|---|---|---|---|
| a **pass** | the tree, the script's text, the check's name, the platform part | the whole check | nothing: `cache:` is `true` by default |
| a **unit proof** | the tree, the `units:` label, the platform part | each unit the check already proved on this tree | `units:`, and a script that reads and writes the unit files |

The engine keeps both in the project's `.orkestra/.database/passes/`, on the machine that
ran the check. A record made in one trak's checkout counts in every other checkout of the
project on that machine that holds the same files. CI sees none of them, so a CI job that
runs the check's script runs everything.

## What "the same files" means

The **tree** is the checkout's files as git would hash them: tracked and untracked,
committed or not, with ignored files left out. Two checkouts holding the same files have
the same tree.

With `ignores_linguist_generated: true`, the files `.gitattributes` marks
`linguist-generated` are also left out, so a change to only those files keeps the tree.
The engine cannot check this promise: a script that reads one of those files passes on
content it never saw.

The **platform part** is the OS and the architecture under `cache_across: platform`, and
the OS alone under `cache_across: os`. Use `os` for a check whose answer does not change
between architectures, so a pass made on an Intel machine is found on an ARM one.

## Passes

Before it runs a check, the engine looks for a pass under the check's key. On a hit the
check does not run, and the step is accepted as if it had passed; the run names it as
reused. A reused `exclusive:` check never waits in the queue.

- **Only a pass is kept.** A failure runs again every time, because the agent sent back
  has to read output from the files it is fixing.
- **Editing the script discards its passes**, because the script's text is in the key.
  Renaming the check does too.
- **The key is taken before the run.** A check that writes files changes the tree, and
  its pass is kept under the tree it started on.
- **`cache: false` turns all of it off** for one check: no pass and no units. Use
  it for a check whose answer depends on the network, the clock or a tool's version.

An agent that runs a check during its own turn, through the `run_check` tool, records a
pass the same way. The pass is kept only when the tree is still the same once the check
finishes, since the agent may have edited files meanwhile. When the step then ends on
those files, the check is reused rather than run a second time.

`ORKESTRA_PASSED_TREE` is the tree this check last passed on in this checkout. It is
kept by the check's name, whatever the script said then. A script can use it to run only
what changed since that pass.

## Units

A **unit** is whatever piece of work a check can prove on its own: a test file, a
package, a page. `units: <label>` gives the check two files:

| Variable | What the script does with it |
|---|---|
| `ORKESTRA_UNITS_PROVEN` | reads it: the units already proven under this label on this tree and platform part, one per line. Skip them |
| `ORKESTRA_UNITS_OUT` | appends to it: each unit as it passes, one per line, the whole line and its newline in one write |

The engine never reads a unit; it is a string one run wrote and a later run reads back.
Write paths from the repository root, so two packages that share a path below their own
directories stay distinct. Write a unit only once it has passed: a unit that failed must
run again.

```bash
#!/bin/bash
# ---
# description: Lints each package. Fails when any package has a lint error.
# units: lint-package
# timeout_seconds: 600
# ---
set -uo pipefail
status=0
for pkg in packages/*/; do
  grep -qxF "$pkg" "$ORKESTRA_UNITS_PROVEN" 2>/dev/null && continue
  if (cd "$pkg" && npm run lint); then
    echo "$pkg" >> "$ORKESTRA_UNITS_OUT"
  else
    status=1
  fi
done
exit "$status"
```

- **Units are kept however the run ended.** A run that fails or times out keeps every unit
  it wrote, so the run after it on the same tree starts where this one stopped.
- **The key holds no script and no check name.** Two checks that declare the same label
  read each other's proofs, provided they agree on `ignores_linguist_generated:` and
  `cache_across:`. A slow check and a light one over the same tests can share a label.
- **Editing the script keeps its unit proofs.** To discard them, change the label.
- **A proof is tied to one tree.** Once a file changes, every unit runs again unless the
  script narrows the run itself, from `ORKESTRA_PASSED_TREE` or a record of its own.
