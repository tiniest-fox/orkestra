# Processes

**Path:** `.orkestra/processes/<name>.sh`, and `.orkestra/.local/processes/<name>.sh` for
one person's copy, which replaces the team's script of the same name.

A process is a long-running program a trak keeps up in its checkout: a dev server, a
component gallery, anything that listens on a port. The engine picks the port, starts the
script, and waits for the port to answer. A process is expected never to exit; exiting is
what it does when something went wrong.

## A minimal example

```bash
#!/bin/bash
# ---
# description: The web app's dev server, with live reload.
# page: true
# ---
exec npx vite --port "$PORT" --strictPort
```

## The header

The same comment block a [check](checks.md#the-header) uses: a `# ---` line after the shebang, each field behind
`# `, and a closing `# ---`. The script follows it and must not be empty.

| Key | Type | Default | What it does |
|---|---|---|---|
| `description:` | string | **required** | What the process is. Every turn it runs beside is told this |
| `page:` | boolean | `false` | Whether it serves a page a person would look at. The app offers to open one that does. A process without a page is still given a port and still probed on it |
| `ready_seconds:` | positive number | `30` | How long the engine waits for `$PORT` to answer, once it has launched the script, before it calls the start a failure and kills the process. Waking a sandbox, copying files into it, installing its tools and running `env.sh` come first and do not count: each of those stages has a limit of its own, and the reason names the one that passed it. Under a runner the port has to answer inside the sandbox first. The tunnel that brings it to the engine's machine is opened then, and has up to `ready_seconds` more to answer, opened again each time it is refused. A start that fails there says the port could not be brought out of the sandbox. A process that exits before the port answers has failed, whatever its exit code |
| `needs:` | list of unit names | `[]` | Processes, [jobs](jobs.md) or [tools](tools.md) that must be ready first, or `setup`, for [`setup.sh` to have passed](jobs.md#waiting-for-setupsh). Starting this one starts the processes it needs; stopping, restarting or an exit of one of them stops this one first. A job or tool it needs, and `setup`, is waited for when this process starts as a unit, through `warm:` or a trigger. A name no file declares, or a cycle, fails the load |
| `triggers:` | list of command names | `[]` | Commands that wait for this process to be running, as a [job's triggers](jobs.md#the-header) wait for the job. Several units may list the same trigger, and a call of it waits for all of them |
| `warm:` | boolean | `false` | Whether the process starts as soon as the checkout is made, as a warm [unit](jobs.md) |
| `place:` | `sandbox` or `host` | both | The one place the engine starts it as a warm unit. A start by name, or the start of a process that `needs:` it, runs it in either place — see [Where a unit runs](jobs.md#where-a-unit-runs) |
| `priority:` | boolean | `false` | Whether the process, with the units it `needs:`, queues ahead of the other units that start as the checkout is made, as a [job's](jobs.md#what-the-engine-does-with-it) does |
| `fixed_port:` | integer, 1–65535 | none | A port the repository's own config expects, such as Postgres on `5432`. The engine passes it as `$PORT` instead of picking one, and the process runs only under a runner — see [A fixed port](#a-fixed-port). Beside `page: true` it fails the load |

**An unknown key fails the load.** These fail with a message saying why:

| Key | Why |
|---|---|
| `timeout_seconds:` | a process is meant to keep running; use `ready_seconds:` for how long it may take to start |
| `asked_every_seconds:` | that is a condition's interval; a process starts once |
| `port:` | the engine picks the port and passes it as `$PORT`; declare a port the repository's config expects as `fixed_port:` |

## Names

The filename, without `.sh`, is the process's name, in lowercase kebab case. An agent lists
it by that name under `processes:`. A name is unique across processes, jobs and tools,
and none of them may be `setup`.

## What the engine does with it

- **It assigns a port** and runs the script in the checkout with `PORT` set, so two
  checkouts never compete for one. The script must pass `$PORT` to the server. A process
  that declares `fixed_port:` gets that port instead.
- **It starts a process** when a person presses start on a trak or on the project
  checkout, before a turn of an agent whose `processes:` lists it, when a turn calls the
  `start_process` tool, when a process that `needs:` it starts, when the checkout is made
  under `warm: true`, or when a trigger of it runs.
- **It tells a process where it runs**, in `ORKESTRA_SANDBOX`: `1` in the trak's or the
  project's sandbox under a runner, `0` on the engine's machine.
- **It tells each turn where a running process is**, in the variable
  `HOSTED_<NAME>_URL`: the process `dev-server` is `HOSTED_DEV_SERVER_URL`.
- **It tells a process where each process it `needs:` is running**, in the same
  `HOSTED_<NAME>_URL`, set when the script starts. Under a runner it is the address the
  needed process answered on inside the sandbox, where both run.
- **It tells a `page: true` process the public address of its page**, in
  `HOSTED_PUBLIC_URL`, where the engine is hosted behind a page domain — a server that
  checks the `Host` header, such as Rails in development, can allow that hostname. The
  variable is unset for a process without a page, on an engine with no page domain, and
  where the hostname would be longer than DNS allows. It takes precedence over the
  address of a needed process named `public`.
- **It never restarts a process on its own.** A process that exits stays down until
  something starts it again. A turn can use `process_status`, `restart_process`,
  `stop_process` and `process_logs`.
- **A trak's checkout may declare its own** under its own `.orkestra/processes/`. Those are
  read on every start and replace the project's process of the same name for that trak
  alone, so a step can add a server and start it in the same trak.

## A fixed port

`fixed_port:` is for a server whose port the repository's own config names, so the
config does not change to run it under Orkestra:

```bash
#!/bin/bash
# ---
# description: The app's Postgres, on the port its database config expects.
# fixed_port: 5432
# ---
exec postgres -D .pgdata -p "$PORT"
```

- **Under a runner**, the engine starts the script in the trak's sandbox with `PORT` set
  to the declared port, and waits for that port to answer inside the sandbox. The trak has
  the sandbox to itself, so nothing else holds the port.
- **On the engine's own machine**, the engine refuses to start the process: the start
  fails, nothing is spawned, and the reason names the port and says the process runs only
  under a runner. Every trak there would compete for the one port. This holds for a trak
  whose agent keeps it on the engine's machine under a runner too.
- **The port is not reachable from the engine's machine.** Other processes are brought out
  through a tunnel; a fixed port is not, because a second trak, or a server already
  running on the engine's machine, would hold the same number there. Turns in the trak's
  sandbox reach it through `HOSTED_<NAME>_URL` as usual.
