# `pnpm ui` fails when its pair is taken between the probe and the bind

`src/ui.ts` probes a pair with `pickPair` and then starts both halves through `pnpm
ui:both`. When something takes either port in between, the half that loses exits with
`EADDRINUSE`, `concurrently -k` stops the other, and the person runs the command again.
`startEngine` in `src/supervisor/engine.ts` searches again from the lost pair instead. Found by
reading; the port window sits below every kernel's ephemeral range, so the race is rare.

**Trigger:** a person reports `pnpm ui` failing with `EADDRINUSE` on a pair it had just
printed. Settled by having `ui.ts` read the exit of `ui:both` and search again from the
lost pair, as `startEngine` does.
