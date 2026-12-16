// types: the shape of a `.orkestra/jobs/*.sh` declaration — work a checkout runs once,
// such as an install or a database a test suite needs, which a command waits for only
// when it calls one of the job's triggers. Exit 0 is ready.

import type { UnitPlace } from "./unit.js"

/** Used when a job's header names no `timeout_seconds`: half an hour, for a slow install. */
export const DEFAULT_JOB_TIMEOUT_SECONDS = 1800

export interface Job {
  /** Derived from the filename: `db-prepare.sh` -> `db-prepare`. */
  readonly name: string
  readonly description: string
  /** The executables whose call waits for this job — the shims the engine writes for it. */
  readonly triggers: readonly string[]
  /** Started as soon as the checkout is made, rather than on the first call of a trigger. */
  readonly warm: boolean
  /**
   * Queued ahead of the other units that start with the checkout, with what it needs.
   * A unit a command waits for still goes ahead of it.
   */
  readonly priority: boolean
  /** The units — jobs, processes or tools — that have to be ready before this one starts. */
  readonly needs: readonly string[]
  /** How long the script may run before it is a failure. */
  readonly timeoutSeconds: number
  /** The one place it applies in; absent, both — see `UnitPlace`. */
  readonly place?: UnitPlace
  /** Absolute, as the library read it. */
  readonly path: string
}
