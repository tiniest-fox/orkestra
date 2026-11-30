# `Sandboxes.stats` is on the port, and nothing in the engine calls it

`stats` read the files a check's prints named inside a trak's sandbox. The engine keeps no
prints, so nothing here asks it, but every implementation of the `Sandboxes` port still has
to provide it, including the ones outside this repository.

**Trigger:** the next change to the `Sandboxes` port that the implementations outside this
repository take in the same release. Settled by removing `stats`, `StatAsked` and `PathStat`
from `src/vcs/ports/sandboxes.ts` and from every implementation together.
