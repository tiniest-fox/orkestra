// port: the hold on an engine's agent work while the host's update runs at boot.
//
// What an agent works from — a new trak's commit, the agent files, `setup.sh` — is what the
// update is about to bring, so a trak's first checkout and every fresh agent turn wait for it.
// Nothing else does: reads, presses and a turn rejoined in its sandbox go on as ever.
//
// **Whatever waited reads the project files and its log again**: both can have moved while it
// was held, so what it read before the wait is not what it runs on.

import { Context, Effect, Option } from "effect"

export interface BootHoldShape {
  /** Whether the hold is in place. Never goes back to `true`. */
  readonly standing: Effect.Effect<boolean>
  /** Waits until the hold has ended, and is over at once where it has. Interruptible. */
  readonly released: Effect.Effect<void>
  /** End the hold. Ending it twice is ending it once. */
  readonly release: Effect.Effect<void>
}

/** Asked for with `Effect.serviceOption`: a layer set with none — `ork`, a flow test — holds nothing. */
export class BootHold extends Context.Tag("workflow/BootHold")<BootHold, BootHoldShape>() {}

/** The hold where one is in place now, and `undefined` where nothing is held. */
export const standingHold: Effect.Effect<BootHoldShape | undefined> = Effect.gen(function* () {
  const hold = Option.getOrUndefined(yield* Effect.serviceOption(BootHold))
  return hold !== undefined && (yield* hold.standing) ? hold : undefined
})

/** `work` once the hold has ended, and at once where nothing is held. */
export const afterBootHold = <A, E, R>(work: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.flatMap(standingHold, (hold) =>
    hold === undefined ? work : Effect.zipRight(hold.released, work),
  )
