// How many passes each of the engine's own actors has finished since this process booted:
// the condition sweep, the forge sweep and the goal reconcile.
//
// Until each has finished one, the engine has not looked at its work, so it cannot say it
// has none. **Only a pass that read the store counts**: one that failed looked at nothing.
// An actor whose job another engine copy holds never finishes a pass here, and a drill
// starts none, so neither ever reads as at rest.
//
// The forge sweep's count crosses the wire as well: auto-merge needs the same green commit on
// two passes, and what the first one read is only in memory.

import { Context, Effect, Layer, Ref } from "effect"

export type BootActor = "conditions" | "forge" | "goals"

export interface BootPassesShape {
  /** Count one finished pass of `actor`. */
  readonly finished: (actor: BootActor) => Effect.Effect<void>
  readonly counts: Effect.Effect<Readonly<Record<BootActor, number>>>
}

export class BootPasses extends Context.Tag("app/BootPasses")<BootPasses, BootPassesShape>() {}

export const BootPassesLayer = Layer.effect(
  BootPasses,
  Effect.map(
    Ref.make<Readonly<Record<BootActor, number>>>({ conditions: 0, forge: 0, goals: 0 }),
    (counts): BootPassesShape => ({
      finished: (actor) => Ref.update(counts, (all) => ({ ...all, [actor]: all[actor] + 1 })),
      counts: Ref.get(counts),
    }),
  ),
)
