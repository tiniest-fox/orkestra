/**
 * What the palette draws before the project's engine is ready: the traks whose title matches,
 * from the list the page was handed, and a line saying what cannot be searched yet.
 */

import type { ReactNode } from "react"
import type { TrakSummaryDto } from "../../api/types"
import type { AgentMark } from "../../format/glyph"
import { findTitles, foundNothing } from "./matches"
import PaletteResults from "./PaletteResults"

const nothing = (): void => {}

const TitlesFound = ({
  query,
  traks,
  agents,
  phone,
  project,
  onTrak,
}: {
  /** What is typed, trimmed. */
  readonly query: string
  readonly traks: readonly TrakSummaryDto[]
  readonly agents: readonly AgentMark[]
  readonly phone: boolean
  /** The project's name, for the line. */
  readonly project: string
  readonly onTrak: () => void
}): ReactNode => {
  const found = findTitles(query, traks)
  const said = `px-3 py-4 ${phone ? "text-base" : "text-sm"}`
  return (
    <>
      {query !== "" &&
        (foundNothing(found) ? (
          <p className={`${said} text-fg-muted`}>No trak title matches “{query}”.</p>
        ) : (
          <PaletteResults
            found={found}
            query={query}
            agents={agents}
            phone={phone}
            onTrak={onTrak}
            // No file is ever found here.
            onFile={nothing}
            onLine={nothing}
          />
        ))}
      <p className={`${said} text-fg-subtle ${query === "" ? "" : "border-t border-border"}`}>
        Archived traks and files can be searched once {project} is ready.
      </p>
    </>
  )
}

export default TitlesFound
