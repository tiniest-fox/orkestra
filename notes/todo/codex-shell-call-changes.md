# A Codex shell command carries no count of what it changed

A Claude turn counts what each shell command changed from snapshot hooks in the
`--settings` file the engine passes. Codex reads its hooks from its home, which the engine
does not write, so a Codex `commandExecution` that edits with `sed -i`, a heredoc or a
script draws no call tail, and its run tail leaves those lines out. A `fileChange` is
counted exactly from its own diffs.

**Trigger:** a `codex app-server` turn that runs `sed -i` with a hook configured, without
writing to the person's Codex home. Settled when that hook fires around the command and its
snapshots reach the outcome as Claude's do.
