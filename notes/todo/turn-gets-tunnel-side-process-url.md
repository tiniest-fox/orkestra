# A turn in a sandbox is handed the tunnel's address for a running process

`turnEnv` hands a turn `HOSTED_<NAME>_URL` from the process's `state.url`, which for a
sandboxed run is the loopback the tunnel answered on at the engine's machine. A turn runs in
the sandbox, where the process may have bound only the other loopback — a server told
`localhost` binds `::1` alone on some hosts. A dependent process is already handed the
loopback that answered inside the sandbox (`Held.inside` in
`src/workflow/adapters/processes-shell.ts`); a turn is not.

**Trigger:** a turn in a sandbox cannot reach a running process at its `HOSTED_<NAME>_URL`.
Settled once `turnEnv` hands a sandboxed turn the address inside the sandbox.
