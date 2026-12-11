# Orkestra reference

How a project tells Orkestra what to do: every file under `.orkestra/`, what each key
in it means, and what the engine does with it. Written for an agent setting Orkestra up
in somebody else's repository.

Start with [concepts](concepts.md), then open the page for the file you are writing.

| Page | Covers |
|---|---|
| [concepts.md](concepts.md) | trak, step, goal, artifact, composer, check, process and gate |
| [agents.md](agents.md) | `.orkestra/agents/*.md`, every frontmatter key, and how a project file layers over a shipped agent |
| [fleet.md](fleet.md) | the agents Orkestra ships, what each is for, and `fleet.yaml` |
| [checks.md](checks.md) | `.orkestra/checks/*.sh` as checks, effects and conditions, and `deploy.sh` |
| [check-caching.md](check-caching.md) | how a check's passes and unit proofs skip work |
| [processes.md](processes.md) | `.orkestra/processes/*.sh`, the long-running servers a trak keeps up |
| [tools.md](tools.md) | `.orkestra/tools/*.sh`, commands the engine installs on first call |
| [jobs.md](jobs.md) | `.orkestra/jobs/*.sh`, work a checkout needs done once, the commands that wait for it, and the shim directory |
| [goals.md](goals.md) | the goal file a goal's composer drafts, and `GOALS.md` |
| [models.md](models.md) | `.orkestra/models.yaml` |
| [worktrees.md](worktrees.md) | `.orkestra/worktrees/setup.sh`, `teardown.sh` and `env.sh` |
| [orkestra-md.md](orkestra-md.md) | `.orkestra/ORKESTRA.md`, guidance given to every step |
| [composition-md.md](composition-md.md) | `.orkestra/COMPOSITION.md`, guidance given to the composer |
| [reports.md](reports.md) | the problem report a trak's page sends through the host, as a receiver maps it |

## The directory

```
.orkestra/
  agents/          one .md file per role
  checks/          shell scripts an agent names as checks, effects or conditions
  processes/       long-running servers
  tools/           commands the engine installs
  jobs/            work a checkout needs done once
  worktrees/       setup.sh, teardown.sh, env.sh
  models.yaml
  fleet.yaml
  ORKESTRA.md
  COMPOSITION.md
  GOALS.md
  deploy.sh
  .local/          one person's copy of the same layout, kept out of git
```

**Every file is optional; the directory is not.** Orkestra ships a fleet of agents, so an
empty `.orkestra/` is a working project. The engine walks up from the directory it
starts in to the nearest `.orkestra/`, as git finds `.git`, and reads only the names
above. Any other entry is left alone. An agent, check, job, process or tool file is a contract:
an unknown key fails the load, naming the file, and the engine refuses to start until it
is fixed.

**MCP servers are not an `.orkestra/` file.** A hosted engine asks its host which servers
each session dials, at every session start; an engine no host started declares none, and
`.orkestra/mcp.yaml` adds nothing. A server the host offers but the trak's owner has not
connected is left out, and a step may stop to ask the owner for it: the trak waits on
every run mode until the owner connects it or tells the step to carry on without it, and
both answers resume the same session. To give a local session a server, set it up in Claude
Code, which every session reads from the checkout and the user's own settings.

**`.orkestra/.local/` is one person's overlay.** It mirrors the layout above, the engine
keeps it out of git, and it is merged over the team's files at load. An agent file there
layers over the team's field by field, as [agents.md](agents.md) describes; a script
there replaces the team's script of the same name; `models.yaml` there adds to the
team's, as [models.md](models.md) describes; every other file there replaces the team's
whole.

The engine also keeps runtime state beside these files — `.database/`, `.worktrees/` and
`.trak/`, and `.shims/` and `.units/` in each checkout. Those are the engine's, and nothing in this reference asks you to write them.
