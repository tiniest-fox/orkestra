# Bugs

- **A mid-step Approve on a `stop` plan can kill the turn for a plan that no longer waits.**
  `approveMidStep` in `src/app/routes/actions.ts` checks the plan waits, then `carryOutFate`
  in `src/app/drive.ts` calls `takeOver`, which interrupts the turn before it appends. A
  composer proposal landing between the two withdraws the plan: replay ignores the approval,
  `decide` reparks the step without the plan's instruction, and the route answers 202. Found by
  reading, in review; not reproduced — the window is between two appends.
- **Three cases in `test/e2e/units.test.ts` can fail when a unit's report is late.** They
  read the reported events once a status file, or a command waiting on it, says the unit
  ended, and `runOne` in `src/workflow/adapters/units-shell.ts` reports the end after it
  writes that file: "makes a command through a shebang script wait…", "never runs where
  setup.sh failed…" and "runs once a failed setup.sh is retried…". Reproduced by pausing
  700 ms between the two; not seen failing without the pause. Waiting for the events each
  asserts, as `units-place.test.ts` does, fixes them.
- **`failedThenRetried` in `test/e2e/units-flow.test.ts` can fail when the log is late.** It
  reads `UnitPassed` off the log once `bundle`'s status file says `passed`, and that file is
  written first. Seen once, in a `verify-light` under load, as `expected [] to deeply equal
  [ 'bundle' ]`; passed on every run after. Waiting on the log first, as `waitsBesideSetup`
  above it does, fixes it.
- **Opening a trak scrolls the list behind it to the top.** The router resets the window's scroll
  on every push, and the list scrolls in the window, so on a desk the rows jump under the drawer;
  Back restores them. Seen in Chromium at both widths on an ordinary page, with the list scrolled
  400 px. `resetScroll: false` on the moves that open a drawer is the likely fix, untried.
