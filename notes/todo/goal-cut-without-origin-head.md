# A goal branch cannot be cut where `origin` names no default branch

`createGoalBranch` in `src/vcs/adapters/git-cli.ts` reads `defaultBranch` and refuses with
"`origin` names no default branch to cut the goal branch from" where the cache has no
`origin/HEAD`. A trak started in an empty repository leaves `origin` that way: the root
commit `bornRoot` makes is never pushed as the default branch. `landInProject` now lands
onto the cache checkout's `HEAD` branch there and names it in `origin/HEAD`, so the gap
closes after the first landing, but a goal created before any landing is still refused.
Found by reading.

**Trigger:** a person creates a goal in a project whose `origin` has no default branch.
Settled once the cut takes the cache checkout's `HEAD` branch, as `landInProject` does, and
pushes the root commit to make both branches on `origin`.
