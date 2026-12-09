Propose the rest of the plan while a step is still running, and what happens to that step. It waits for the person at the plan gate, exactly as a plan you file at the end of a turn would, and nothing changes until it is approved. Proposing again replaces a plan still waiting.

`title`, `steps`, `rationale` and `ambiguity` are a plan's own fields, written as you would write them at the end of a turn: `steps` are what follows the running step, and replace everything planned after it.

`running` is what approving does to the step running now — one of:
- `{"fate": "continue"}` — it keeps going untouched, and the plan follows it.
- `{"fate": "interrupt", "message": "…"}` — it is sent your message, which it reads at its next tool call, and keeps going. Word the message for that step: what to take in, in its own terms.
- `{"fate": "stop", "instruction": "…"}` — its turn is stopped, its work so far kept, and it runs again first on your instruction. What it was doing is lost, so choose this only where carrying on would be wasted work.

Refused where no step is running, and where the work is already waiting on you for another reason.
