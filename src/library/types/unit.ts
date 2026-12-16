// types: what jobs, processes and tools share as units — something a checkout gets ready,
// started warm beside setup or lazily on the first call of one of its triggers.

/** Which file kind a unit was declared in. */
export type UnitKind = "job" | "process" | "tool"

/** One unit, whatever its kind: what the scheduler and the shims need of it. */
export interface UnitOf {
  readonly name: string
  readonly kind: UnitKind
  readonly triggers: readonly string[]
  readonly warm: boolean
  /** Joins the queue ahead of the others that start with the checkout. */
  readonly priority: boolean
  readonly needs: readonly string[]
}

/**
 * A trigger is a file name in the shim directory and a word a shell runs, so it is held to
 * what a command name is: no slash, no space, nothing a shell would read as syntax.
 */
export const TRIGGER = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/
