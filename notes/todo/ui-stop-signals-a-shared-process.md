# `pnpm ui:stop` ends every engine in a process that holds several

`src/ui-stop.ts` sends SIGTERM to the pid in the project's `daemon.json` once `/api/health`
confirms the project. An engine a host starts as a value writes the host's pid there, so the
signal reaches the host and every other project's engine in it. Found by reading.

**Trigger:** someone runs `pnpm ui:stop` for a project whose engine a host started. Settled
once `daemon.json` says the process is shared and `ui:stop` refuses it.
