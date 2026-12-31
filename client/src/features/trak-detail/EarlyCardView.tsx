/**
 * The card a trak opened before the engine answers ends with — `earlyCard` picks it. The
 * heading is the trak's, the body is placeholder lines, and every press is drawn off: the
 * trak's own detail replaces the card whole, and only that card's presses act.
 */

import type { ReactNode } from "react"
import {
  Archive,
  CircleSlash,
  GitMerge,
  MessageCircleQuestion,
  RotateCcw,
  Send,
  TriangleAlert,
} from "lucide-react"
import Button from "../../components/Button"
import Skeleton from "../../components/Skeleton"
import CardShell from "./cards/CardShell"
import GatePresses from "./cards/gate/GatePresses"
import type { Recomposing } from "./chat-bar/useRecompose"
import type { EarlyCardOf } from "./earlyCard"
import { Shell } from "./turns/output/FailedNotice"
import type { Approval } from "./useApprove"

const nothing = (): void => {}

const APPROVAL: Approval = {
  approve: nothing,
  approveWith: nothing,
  isPending: false,
  disabled: true,
  said: undefined,
}

/** `asking` is what `GatePresses` turns the press off by. */
const RECOMPOSING: Recomposing = {
  asking: true,
  open: nothing,
  note: undefined,
  from: undefined,
  cancel: nothing,
  draft: "",
  write: nothing,
  send: nothing,
  isPending: false,
  disabled: true,
  said: undefined,
}

const EarlyCardView = ({
  card,
  drives,
  pulse,
}: {
  readonly card: EarlyCardOf
  /** Whether the viewer may press what the card asks, which is whether its presses are drawn. */
  readonly drives: boolean
  /** Whether the content is on its way, which it is not while the start has failed. */
  readonly pulse: boolean
}): ReactNode => {
  const lines = <Skeleton shape="decisions" count={3} pulse={pulse} />
  switch (card.kind) {
    case "review":
      return (
        <CardShell
          head={card.head}
          actions={
            drives ? (
              <GatePresses
                approval={APPROVAL}
                {...(card.recompose ? { recomposing: RECOMPOSING } : {})}
              />
            ) : undefined
          }
        >
          {lines}
        </CardShell>
      )
    case "questions":
      return (
        <CardShell icon={MessageCircleQuestion} tone="waiting" head={card.head}>
          {lines}
          {drives && (
            <div className="flex justify-end">
              <Button size="sm" icon={Send} disabled>
                Send answers
              </Button>
            </div>
          )}
        </CardShell>
      )
    case "stopped": {
      const warn = card.words.warn === true
      return (
        <Shell
          icon={warn ? <TriangleAlert size={11} /> : <CircleSlash size={11} />}
          head={card.words.head}
          tone={warn ? "waiting" : "bad"}
        >
          {lines}
          <div className="mt-1 flex">
            <Button size="sm" variant="quiet" icon={RotateCcw} disabled>
              Try again
            </Button>
          </div>
        </Shell>
      )
    }
    case "finished":
      return (
        <div className="flex min-w-0 flex-col gap-4">
          <p className="text-lg leading-6 text-fg">{card.lead}</p>
          <div className="rounded-surface border border-border bg-surface p-4">{lines}</div>
          {drives && (
            <div className="flex justify-end gap-2">
              <Button variant={card.merge ? "quiet" : "primary"} icon={Archive} disabled>
                Archive
              </Button>
              {card.merge && (
                <Button icon={GitMerge} disabled>
                  Merge
                </Button>
              )}
            </div>
          )}
        </div>
      )
  }
}

export default EarlyCardView
