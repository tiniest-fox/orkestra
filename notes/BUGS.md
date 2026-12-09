# Bugs

- **A mid-step Approve on a `stop` plan can kill the turn for a plan that no longer waits.**
  `approveMidStep` in `src/app/routes/actions.ts` checks the plan waits, then `carryOutFate`
  in `src/app/drive.ts` calls `takeOver`, which interrupts the turn before it appends. A
  composer proposal landing between the two withdraws the plan: replay ignores the approval,
  `decide` reparks the step without the plan's instruction, and the route answers 202. Found by
  reading, in review; not reproduced — the window is between two appends.
