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
- **Opening a trak scrolls the list behind it to the top.** The router resets the window's scroll
  on every push, and the list scrolls in the window, so on a desk the rows jump under the drawer;
  Back restores them. Seen in Chromium at both widths on an ordinary page, with the list scrolled
  400 px. `resetScroll: false` on the moves that open a drawer is the likely fix, untried.
- **An engine's sweeps are stopped after the store under them has closed.** In `programOf` in
  `src/app/serve-engine.ts` the boot's actors, a host's own among them, are forked into the
  outermost scope, which closes after `engineLayers` is released. A stop waits for them, but an
  append one of them is in the middle of fails with `database is not open`. Reproduced with a
  host actor whose append could not be interrupted. Closing the actors' scope inside the layers
  fixes it, and moves when `daemon.json` is removed.
- **A client that asks to upgrade and then disconnects can end the engine's process.** Node
  hands an upgraded socket over with no `error` listener, and nothing in
  `closingEveryConnection` in `src/app/serve-engine.ts` adds one, so a reset connection raises
  an uncaught `read ECONNRESET`. Reproduced with a request to upgrade that left a 30 MB response
  unread and disconnected. In a process that holds several engines, one such client can end
  them all. An `error` listener on each socket the server accepts would fix it.
- **A WebSocket that a host's own route accepted holds a stop open until its client leaves.** The
  platform closes its WebSocket server before the HTTP server, and that close waits for every
  client. `closingEveryConnection` in `src/app/serve-engine.ts` destroys the sockets only once
  the HTTP server closes, which is never reached. Reproduced with `stop` and with a SIGTERM. No
  route of the engine's own accepts a WebSocket. Destroying the sockets before the platform's
  release starts would fix it.
- **A process start ends an `env.sh` that runs past 2 minutes, whatever its `timeout_seconds`.**
  The script runs while the start is at `Launching`, whose limit in `LIMITS` in
  `src/workflow/adapters/processes-shell.ts` is 2 minutes, so a longer `timeout_seconds` is
  never reached and the reason says `starting its script` rather than naming `env.sh`. Turns and
  checks have no stage limits and wait the whole timeout. Found by reading; not reproduced. A
  stage for the script's own run, or a pause of the limit while it runs, would fix it.
- **One trak whose log cannot be read keeps every conversation owed at boot from starting.**
  `kickOwed` in `src/app/composer-drives.ts` catches a failure around its whole loop, so the
  traks listed after the unreadable one are never asked, and their waiting messages stay unread
  until somebody writes to them again. Found by reading. Catching the failure per trak, as
  `reconcileGoals` does for a proposed goal, fixes it.
- **An untracked file whose name holds a `"`, a backslash or a control character is missing from
  the uncommitted changes.** `untrackedIn` in `src/vcs/adapters/git-cli.ts` reads `git ls-files` by
  line, where git writes such a name quoted, so the diff of the quoted name finds no file and
  prints nothing. Reproduced. Listing with `-z` and handing the names over NUL-separated fixes it.
