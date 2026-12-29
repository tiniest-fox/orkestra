# An archive that fails after releasing a sandbox can refuse its Restart

Under a runner the removal releases the sandbox and then deletes the trak's branch, here and on
`origin`. Where the delete on `origin` fails after the local branch went, the trak is
`Failed(archive)` with no sandbox. Its Restart reaches `droppedAbsent`, which asks only whether
the target branch holds the last recorded commit. A trak archived without being merged then
refuses every Restart, though its archive was already past the point of keeping that commit. A
trak that recorded no commit carries on. Found by reading.

**Trigger:** a trak with a recorded commit fails its archive with `has no sandbox` right after
one that failed on `read origin branch` or `delete origin branch`. Settled once a Restart can
tell that this trak's own archive released the sandbox, such as an event written at the release.
