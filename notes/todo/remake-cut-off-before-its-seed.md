# A remake cut off before its seed leaves a sandbox nothing seeds

`remakeSandbox` creates the new sandbox and then seeds it, and writes no seed event. Where the
seed fails, or the engine goes between the two, the sandbox answers and its checkout has no git
repository, while the log still says the seed passed — so `seedBeside` starts none. The sandbox
carries the current seed version from its `create`, so `Sandboxes.awake` finds it neither absent
nor stale and does not make it again. Every later commit fails until a person presses Rebuild.
A host's adapter may owe the remake again after a failure, but not after an engine restart.
The failed seed is reproduced in `test/e2e/seed-beside.test.ts`; the restart was found by reading.

**Trigger:** a trak whose log says `SeedPassed`, or has no seed event, fails with `has no git
repository`. Settled once a remake's unfinished seed is on the log, as `SeedStarted` puts a first
one there, so the next work in the checkout runs it again.
