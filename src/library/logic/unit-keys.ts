// logic: the header keys jobs, processes and tools share as units.

import { Schema } from "effect"
import { TRIGGER, type UnitPlace } from "../types/unit.js"

/** `place:`, as each unit kind's header decodes it. */
export const PlaceKey = Schema.optional(Schema.Literal("sandbox", "host"))

/** What a refused header says of `place:`. */
export const PLACE_RULE = "`place:` must be `sandbox` or `host`, or absent for both"

/** A unit's `place`, spread into its declaration: nothing where the header names none. */
export const placed = (place: UnitPlace | undefined): { readonly place?: UnitPlace } =>
  place === undefined ? {} : { place }

/** Why a `triggers:` list cannot be used, or nothing where every entry is a command name. */
export const badTrigger = (triggers: readonly string[]): string | undefined => {
  const bad = triggers.find((t) => !TRIGGER.test(t))
  return bad === undefined
    ? undefined
    : `\`triggers:\` names \`${bad}\`, which cannot be a command — a trigger is the name a shell runs, so use letters, digits, \`.\`, \`_\`, \`+\` and \`-\`, with no path.`
}
