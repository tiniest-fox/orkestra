# A person's mid-step Approve on an engine with no host does not count as a touch

`touchedBy` in `src/workflow/domain/activity.ts` counts `MidStepApproved` only when it
carries `by`, so that a stop the run mode approved does not float the trak. With no host,
a person's Approve carries no `by` either, so it reads as the engine's and the trak keeps
its old place in `Needs you`.

**Trigger:** someone notices a trak they approved a mid-step plan on sorting below one they
did not. Settled by giving `MidStepApproved` a field that says a person pressed it, set by
`approveMidStep` in `src/app/routes/actions.ts`, and reading that field in `touchedBy`.
