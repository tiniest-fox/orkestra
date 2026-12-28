# The setup gate lets a command through when its hook times out

Claude Code runs a call whose `PreToolUse` hook reached its timeout, unless the hook sets
`onFailure: "block"`. The setup gate's hook in `src/agent/providers/claude/argv.ts` sets it only
where a seed gate shares the command, so with no seed running a `Bash` call that waits for
`SetupGate.waitSeconds` then runs beside an unfinished setup. That limit is a minute past the
setup script's own, so it takes a status write that failed or came late. A skill's shell command
does not wait for setup at all. The timeout was reproduced on the seed gate, on 2.1.358; this
gate was found by reading.

**Trigger:** a command runs before setup ended because its hook timed out. Settled by setting
`onFailure: "block"` on that hook too, once it is decided that a refused command is better there
than an early one.
