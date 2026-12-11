/**
 * What an `@` at the start of the empty trak's field means: the picker's question while the
 * name is still being typed, and the agent a trak starts with once it is sent.
 *
 * **Only a leading `@` names an agent, and only one a person may start with.** Anywhere
 * else in the text, or naming anything not offered, it is the person's words and goes to
 * the orchestrator as written — so an `@` in a question is never swallowed.
 */

import type { AgentDto } from "../../api/types"

/** Still typing the name: `@` and no whitespace after it yet. */
const TYPING = /^@([^\s@]*)$/

/** A name and whatever follows it. */
const NAMED = /^@(\S+)(?:\s+([\s\S]*))?$/

/**
 * The startable agents the picker offers for what is in the field, or `undefined` where the
 * field is not naming one. An empty list is a name that matches nothing, which the picker
 * says rather than vanishing under the cursor.
 */
export const mentionOffers = (
  text: string,
  agents: readonly AgentDto[],
): readonly AgentDto[] | undefined => {
  const typing = TYPING.exec(text)
  if (typing === null) return undefined
  const prefix = (typing[1] ?? "").toLowerCase()
  return agents.filter((a) => a.start && a.name.toLowerCase().startsWith(prefix))
}

/** What a send starts: an agent and the request it is given, or the orchestrator. */
export interface Opening {
  /** `undefined` is the orchestrator. */
  readonly agent: string | undefined
  readonly description: string
}

/** Splits a leading `@name` off the text, where it names an agent a person may start with. */
export const opening = (text: string, agents: readonly AgentDto[]): Opening => {
  const named = NAMED.exec(text.trim())
  const name = named?.[1]
  const agent = agents.find((a) => a.start && a.name === name)
  return agent === undefined
    ? { agent: undefined, description: text.trim() }
    : { agent: agent.name, description: (named?.[2] ?? "").trim() }
}
