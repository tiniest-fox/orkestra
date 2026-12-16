# A `~/.bashrc` that prepends to PATH can put a Codex turn's shims behind it

On a Debian-built bash, `bash -c` sources `~/.bashrc` when it judges itself started by sshd,
which happens under an SSH session at a shell level below 2. A `~/.bashrc` that prepends to
`PATH` then runs after `BASH_ENV` has sourced `.orkestra/.units/path.sh`, so the shim
directory is no longer first. On one such machine, the two Codex cases in
`test/e2e/units-turns.test.ts` fail when the engine's `verify` check runs them, and pass from
an SSH shell at `SHLVL=2`. CI does not see it. A real Codex turn on that machine likely
behaves the same: a trigger runs before its unit is ready.

**Trigger:** a Codex turn on a real machine runs a trigger before its unit passed, or those
two tests fail somewhere other than a host whose `~/.bashrc` prepends to `PATH`. Settled
once the test helper `bash` in `test/support/units.ts` runs without the user's rc files and
the engine's Codex turn puts the shims first after rc files run.
