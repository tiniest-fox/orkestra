# A Codex turn under zsh may run a trigger without waiting for its unit

A Codex turn rebuilds `PATH` from a shell snapshot and its bundled `codex-path`, which moves
the shim directory `.orkestra/.shims/` down. The engine answers that with `BASH_ENV`, naming
`.orkestra/.units/path.sh`. Bash sources that file; zsh never reads `BASH_ENV`. So when Codex
runs commands through zsh, a trigger may find the real command first and run it before its
unit is ready. Only bash has been tested. `ZDOTDIR` pointing at a directory whose `.zshenv`
sources `path.sh` is the likely fix.

**Trigger:** a Codex turn on a machine whose login shell is zsh runs a trigger before its
unit passed. Settled once a Codex turn under zsh waits for the unit, by a test that runs the
command through `zsh -c` the way `units-turns.test.ts` runs it through bash.
