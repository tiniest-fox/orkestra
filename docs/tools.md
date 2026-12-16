# Tools

**Path:** `.orkestra/tools/<name>.sh`, and `.orkestra/.local/tools/<name>.sh` for one
person's copy, which replaces the team's script of the same name.

A tool file declares a command the engine installs on its first call rather than one the
machine or the sandbox image already carries. The script does the download itself: the
engine reads only the header, and hands the script the directory to install into. A tool
is a [unit](jobs.md), so its command waits for the install as a job's triggers wait for
the job.

## A minimal example

```sh
#!/bin/sh
# ---
# description: The rclone command-line client.
# version: "1.70"
# ---
set -eu
curl -fsSL "https://downloads.rclone.org/v1.70.0/rclone-v1.70.0-linux-amd64.zip" -o /tmp/rclone.zip
unzip -j /tmp/rclone.zip '*/rclone' -d "$1"
chmod 755 "$1/rclone"
```

## The header

The same comment block a [check](checks.md#the-header) uses: a `# ---` line after the shebang, each field behind
`# `, and a closing `# ---`. The script follows it and must not be empty.

| Key | Type | Default | What it does |
|---|---|---|---|
| `description:` | string | **required** | What the tool is |
| `version:` | string | **required** | Names the directory the install lands in, so changing it installs again. Letters, digits, `.`, `_`, `+` and `-`. Quote a version YAML would read as a number: `"1.70"`, not `1.70` |
| `triggers:` | list of command names | the tool's name | The commands that wait for the install. Each must be a file the script installs under that name. A job or a process may list the same trigger, and a call of it waits for them too; two tools listing one trigger fail the load, since each installs its own program under that name |
| `warm:` | boolean | `false` | Whether the install starts as soon as a checkout is made, rather than on the first call |
| `priority:` | boolean | `false` | Whether the install, with the units it `needs:`, queues ahead of the other units that start as the checkout is made, as a [job's](jobs.md#what-the-engine-does-with-it) does |
| `needs:` | list of unit names | `[]` | [Jobs](jobs.md), processes or tools that must be ready before the install runs, or `setup`, for [`setup.sh` to have passed](jobs.md#waiting-for-setupsh). A name no file declares, or a cycle, fails the load |
| `place:` | `sandbox` or `host` | both | The one place the tool installs in. In the other, its triggers run the command already on `PATH` — see [Where a unit runs](jobs.md#where-a-unit-runs) |

**An unknown key fails the load.** These fail with a message saying why:

| Key | Why |
|---|---|
| `url:` | the script downloads the tool, so the address belongs in its body |
| `checksum:` | the script checks what it fetched |
| `arch:` | the script picks the build for the machine it runs on |

## Names

The filename, without `.sh`, is the command a call names: `rclone.sh` declares `rclone`.
It may use letters, digits, `.`, `_` and `-`. A name is unique across tools, jobs and
processes, and none of them may be `setup`.

## The script

The script installs the tool into the directory it is handed as `$1`, and bash runs it.

- **On the engine's machine, a tool installs once per machine** for each name and
  version, under `tools/<name>/<version>/` in Orkestra's state directory —
  `~/Library/Application Support/Orkestra/` on macOS, `~/.config/orkestra/` on Linux —
  and every checkout uses that copy. **In a sandbox** it installs under
  `$HOME/.orkestra/tools/<name>/<version>/`.
- **Checkouts that ask at once install once.** The first takes a lock beside the
  directory; the others wait for it. A lock whose holder died is taken over.
- **An install counts only once the script exits 0.** A failed install leaves no mark, and
  the next call installs again into an emptied directory.
- **The install runs with `ORKESTRA_UNIT` set**, so a command it calls never waits on a
  unit, and with `ORKESTRA_SANDBOX` saying where it runs — see
  [Where a unit runs](jobs.md#where-a-unit-runs).
