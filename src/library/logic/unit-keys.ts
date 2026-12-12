// logic: the header keys jobs, processes and tools share as units.

import { TRIGGER } from "../types/unit.js"

/** Why a `triggers:` list cannot be used, or nothing where every entry is a command name. */
export const badTrigger = (triggers: readonly string[]): string | undefined => {
  const bad = triggers.find((t) => !TRIGGER.test(t))
  return bad === undefined
    ? undefined
    : `\`triggers:\` names \`${bad}\`, which cannot be a command — a trigger is the name a shell runs, so use letters, digits, \`.\`, \`_\`, \`+\` and \`-\`, with no path.`
}
