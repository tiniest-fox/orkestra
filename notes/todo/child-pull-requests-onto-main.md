# A spawned child could land on main through its own pull request

Today a child lands only by merging into its parent's checkout, and the engine counts no
GitHub merge as its landing. The other mode — each piece reviewed and merged on main one
at a time, and the parent rebased onto main at the join — is not built.

What exists to build it on: `Vcs.moveOntoBase`, which already moves a branch whose pull
request merged onto `origin/<base>`; the `merged` wait; and the forge sweep, which
archives a goal's trak once its pull request merges.

What it would need:

- children cut from `origin/main` rather than from the parent's branch;
- a landing choice for each spawn in the plan — parent or main;
- a join that waits for each main-landing child's pull request to merge;
- a rebase of the parent onto main at the join;
- `ORKESTRA_PARENT_BRANCH` unset, or the shipped `open-pr` refusal lifted, for such a child.

**Trigger:** someone wants a spawn's pieces reviewed and merged on main one at a time
rather than in one pull request from the parent.
