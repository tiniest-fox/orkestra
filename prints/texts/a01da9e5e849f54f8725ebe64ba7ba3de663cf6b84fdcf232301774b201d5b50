/**
 * The envelope an agent closed its words on, found by the engine's own scan — for the
 * stretch of a live turn before the engine reports it.
 *
 * The engine appends `AgentReturned` only after it has decoded the envelope, vetted it
 * and fetched the turn's work, and that can take several seconds. The `Text` holding the
 * envelope is already on screen by then, and it would draw as a raw code block that drops
 * out the moment the card appears. Everywhere else the client subtracts the slice the
 * event carries; this is the same slice, found the way the engine finds it.
 *
 * On the seam because `extractJson` is a value of the wire package, which only `api/` may
 * import as one.
 */

import { extractJson } from "@orkestra/shared/extract"
import { Option } from "effect"

/**
 * The slice `text` ends on when it is an envelope, or `undefined`.
 *
 * **Only an object with a string `type`, and only at the very end.** Every shape an agent
 * files has `type`, and the contract asks for it last — so JSON with anything after it is
 * a snippet the agent is still talking about, and a block without `type` is a config
 * sample rather than an answer. Either is left drawn.
 */
export const closingEnvelope = (text: string): string | undefined => {
  const found = Option.getOrUndefined(extractJson(text))
  if (found === undefined) return undefined
  const { value, envelope } = found
  const typed =
    typeof value === "object" && value !== null && "type" in value && typeof value.type === "string"
  if (!typed) return undefined
  const after = text.slice(text.lastIndexOf(envelope) + envelope.length)
  return after.trim() === "" ? envelope : undefined
}
