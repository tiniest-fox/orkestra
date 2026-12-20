# A composer conversation with no checkout is handed the shim in the project's sandbox

`ConverseComposer` in `src/workflow/runtime.ts` falls back to the shim on this machine when
the trak has no checkout, even where the turn runs in the project's sandbox under an
external store. The shim's command is not in that sandbox, and no tunnel is held for a trak
without a checkout, so that session lists a server that cannot start. The compose turn
hands no server in that case.

**Trigger:** a composer conversation on a trak with no checkout, under an external store,
shows a failed `orkestra-trak` server. Settled once that turn is handed either no server or
one it reaches over HTTP, as a goal composer's `GoalServers.reached` is.
