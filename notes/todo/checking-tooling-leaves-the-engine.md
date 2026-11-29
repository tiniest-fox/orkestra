# A dependency bump breaks every trak's checks until the host is redeployed

The engine hands every check its own stage runner through `ORKESTRA_STAGES`, and its own
recording hook and vitest setup file beside it, all built from whatever commit the host was
last deployed from. Those are the parts that know pnpm and vitest, so a bump that changes
what they must do — vitest 5 no longer ships `tinyrainbow` beside itself — crashes the
checks of every trak on the new version until a person rebuilds the host. The branch making
the bump cannot repair it: the engine also reads check scripts from the default branch's
commit, not the trak's.

The settled shape is to move the tooling into a separate repository that a project
installs as a dependency, so the branch's lockfile pins the runner and a bump and the
runner change it needs land in one commit:

- **Moves to the package:** the stage runner (`src/check-stages.ts`), the unit proofs
  (`src/app/proofs.ts`), the recording hook (`src/recording-hook.ts`) and the vitest setup
  file (`src/recording-vitest.ts`).
- **The engine keeps:** running a check, its timeout and the `exclusive:` queue, the pass
  record, the `run_check` tool, and the environment contract a check reads.
- **The engine changes:** a branch that changes its own check scripts runs its own version,
  and the gate shows that change to the person, rather than main's version running alone.
- **Open:** what the other projects that call `ORKESTRA_STAGES` today move to.

**Trigger:** the next dependency bump that crashes checks across traks until a redeploy, or
a project other than this one asking for the stage runner. Settled once a bump of vitest or
pnpm in a branch passes that branch's own checks with no host rebuild.
