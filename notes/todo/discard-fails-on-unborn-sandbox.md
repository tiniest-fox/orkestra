# A discard in a sandbox whose HEAD is unborn fails with git's exit 128

`DISCARD_SCRIPT` opens with `git rev-parse --abbrev-ref HEAD`, which exits 128 on an unborn
`HEAD` — a sandbox whose seed fetched the trak's branch and never checked it out. A replan
or a model switch that discards the checkout then fails with `ambiguous argument 'HEAD'`
rather than a reason a person can act on. `COMMIT_SCRIPT` and `CARRY_OUT_SCRIPT` already
open with `BORN_CHECK` and report the state as `UNBORN_EXIT`. Found by reading.

**Trigger:** a discard fails on such a sandbox. Settled once `DISCARD_SCRIPT` opens with
`BORN_CHECK` and `discardIn` answers `UNBORN_EXIT` as nothing to discard, or with a reason
that names the missing commit.
