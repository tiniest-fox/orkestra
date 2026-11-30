# A killed or timed-out check run loses the unit proofs it had already made

skore appends the test files a stage proved to `ORKESTRA_UNITS_OUT`, and records them in its
own store, only when the stage ends. A `verify` or `verify-light` run that the engine kills
at its timeout, or that a person stops, ends no stage, so the engine keeps none of the files
that passed before the kill. The engine's own runner wrote each file as it passed, so the
same run used to keep them. Prints still skip most of those files on the next run, so the
cost is usually small.

**Trigger:** a long `verify` run is killed or times out, and the run after it reruns test
files that had already passed on the same tree. Settled by skore writing each unit as it
passes, and this repository taking that release.
