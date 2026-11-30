# A branch that changes its own check scripts still runs the default branch's

The engine reads a check script from the default branch's commit rather than the trak's. A branch that changes `verify.sh` together with the dependency it
needs — a new skore flag, or a vitest bump that changes how the script calls it — is
checked by the old script against the new dependency until the branch merges.

**Trigger:** a branch fails its own checks only because the check script it changed did not
run. Settled once a branch that changes its check scripts runs its own version, and the gate
shows that change to the person.
