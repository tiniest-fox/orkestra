/**
 * The `@` picker: the agents a person may start a trak with, as a band on the empty trak's
 * field while an `@name` is being typed at its start.
 *
 * **On the field's top edge, as the field's own band**, which squares the box's top corners
 * to meet it — `ChatBar`'s `above` — so the list reads as what the field is asking, not as
 * a menu floating over the page. It grows upward from the field, which keeps the field
 * where the person was looking.
 *
 * **Each row is the agent's mark, its name and the first sentence of its file's
 * `description:`**, so two neighboring agents read apart. A row whose CLI a host has
 * blocked is turned off, in `Button`'s disabled look.
 */

import type { ReactNode } from "react"
import type { AgentDto } from "../../api/types"
import Plate from "../../components/Plate"
import { glyphFor } from "../../format/glyph"
import { firstSentence } from "./firstSentence"

const MentionList = ({
  offers,
  onPick,
  blocked,
}: {
  /** The startable agents the typed prefix matches — `mentionOffers`. */
  readonly offers: readonly AgentDto[]
  readonly onPick: (name: string) => void
  /** Whether the agent runs on a CLI a host has blocked. */
  readonly blocked: (agent: AgentDto) => boolean
}): ReactNode => (
  <div
    role="group"
    aria-label="Start with an agent"
    className="flex max-h-60 min-w-0 flex-col overflow-y-auto rounded-t-control border border-b-0 border-border bg-surface p-1"
  >
    {offers.length === 0 ? (
      <p className="px-2 py-1.5 text-sm text-fg-subtle">
        No agent by that name. Sent as it is, it goes to the orchestrator.
      </p>
    ) : (
      offers.map((agent) => {
        const Glyph = glyphFor(agent.icon)
        return (
          <button
            key={agent.name}
            type="button"
            disabled={blocked(agent)}
            onClick={() => {
              onPick(agent.name)
            }}
            className="flex min-w-0 items-center gap-2 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-hover-row disabled:cursor-not-allowed disabled:opacity-45 max-sm:min-h-11"
          >
            <Plate tone="neutral">
              <Glyph size={14} aria-hidden />
            </Plate>
            <span className="shrink-0 font-mono text-sm font-medium text-fg">@{agent.name}</span>
            <span className="min-w-0 flex-1 truncate text-sm text-fg-muted">
              {firstSentence(agent.description)}
            </span>
          </button>
        )
      })
    )}
  </div>
)

export default MentionList
