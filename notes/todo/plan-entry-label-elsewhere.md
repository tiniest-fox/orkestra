# The composer's short label shows only on the Compose cards

The composer writes a `label` on each plan entry and on each proposal, and the wire carries
it (`AgentStepDto.label`, `ProposalDto.label`). Only the Compose tab's step cards read it.
The plan card at the gate, the step map, the step tab's header and the mid-step plan card
still lead with the instruction, so one step reads two ways on two surfaces.

**Trigger:** a person asks for the label on another surface, or the instruction is found
too long to scan there. Settled once each surface that names a plan entry either leads with
the label, with the instruction's first line where there is none, or keeps the instruction
on purpose.
