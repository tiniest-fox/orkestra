# A pull or reconcile over a dirty tree fails in a SHA-256 project under git 2.43

The engine sets uncommitted changes aside with `git stash push`. Git 2.43, Ubuntu 24.04's
git, refuses every `stash push` in a SHA-256 repository with `Cannot save the current
status`, from the command line too, so the press fails as `GitFailed` under op `stash`.
Reproduced on git 2.43.0. `git stash create` and `git stash store` work there, but `create`
takes no untracked files. The SHA-256 contract run skips its stash cases on such a git.

**Trigger:** a person reports the failure, or the git version that fixes `stash push` is
known. Settled when the engine names the git it needs for a SHA-256 project, or sets changes
aside without `stash push`.
