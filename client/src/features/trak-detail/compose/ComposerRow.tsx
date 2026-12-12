/**
 * A run of the composer on the Compose thread, drawn as conversation on the thread's own
 * background — no card, no head. The composer is not a step: what it said, what the person
 * said to it, and what it proposed are the conversation the step cards sit in.
 *
 * **In log order**, so a plan proposed after a prose reply draws under that reply and the
 * person's answer to it. What the run raised is placed at its newest ending.
 *
 * A re-run the person did not ask for in their own words opens with one quiet line saying
 * why the orchestrator was asked again; a re-entry the person typed is their bubble instead.
 * While the run works, the newest of its activity sits under the words, as a step card's
 * would; where the trak stopped here, the stopped notice ends it.
 */

import type { ReactNode } from "react"
import CardActivity from "./CardActivity"
import type { CardPresses } from "./CardContent"
import RaisedView from "./RaisedView"
import type { Placed } from "./talk"
import TalkView from "./TalkView"
import type { ComposeItem, Raised } from "./thread"

type Entry =
  | { readonly _tag: "Talk"; readonly placed: Placed }
  | { readonly _tag: "Raised"; readonly raised: Raised }

const said = (placed: Placed): Entry => ({ _tag: "Talk", placed })

/**
 * Talk and what the run raised, in log order. Talk keeps the order `talk.ts` gave it — a
 * reply sits above what its turn filed, though it ends later — and what was raised goes in
 * before the first talk said after it; talk with no log index stays last.
 */
const inOrder = (item: ComposeItem, talk: readonly Placed[]): readonly Entry[] => {
  const raised = item.raised.map((r): Entry => ({ _tag: "Raised", raised: r }))
  const ended = item.spot.row.ends.at(-1)
  const after =
    ended === undefined ? -1 : talk.findIndex((p) => p.index === undefined || p.index > ended)
  const cut = after === -1 ? talk.length : after
  return [...talk.slice(0, cut).map(said), ...raised, ...talk.slice(cut).map(said)]
}

const ComposerRow = ({
  item,
  talk,
  reason,
  live,
  notice,
  presses,
}: {
  readonly item: ComposeItem
  readonly talk: readonly Placed[]
  /** Why the orchestrator was asked again, where no person's words say it. */
  readonly reason: string | undefined
  /** Whether something drives the trak. */
  readonly live: boolean
  readonly notice: ReactNode
  readonly presses: CardPresses
}): ReactNode => {
  const { row } = item.spot
  const { gate, acts, agents, handOffBase } = presses
  return (
    <ul aria-label="Talk with the orchestrator" className="flex min-w-0 flex-col gap-2 py-1">
      {reason !== undefined && (
        <li className="min-w-0 truncate pl-8 font-mono text-2xs text-fg-subtle">
          Back to the orchestrator · {reason}
        </li>
      )}
      {inOrder(item, talk).map((e, i) =>
        e._tag === "Talk" ? (
          <TalkView
            key={e.placed.talk.key}
            talk={e.placed.talk}
            row={row}
            agents={agents}
            handOffBase={handOffBase}
            acts={acts}
          />
        ) : (
          <RaisedView
            // oxlint-disable-next-line react/no-array-index-key -- a run's raised list only grows
            key={`raised:${String(i)}`}
            raised={e.raised}
            gate={gate}
            agents={agents}
            handOffBase={handOffBase}
          />
        ),
      )}
      {row.status === "running" && (
        <li className="flex min-w-0 flex-col gap-2">
          <CardActivity spot={item.spot} live={live} quiet={notice !== undefined} />
        </li>
      )}
      {notice === undefined ? undefined : <li className="min-w-0 pl-8">{notice}</li>}
    </ul>
  )
}

export default ComposerRow
