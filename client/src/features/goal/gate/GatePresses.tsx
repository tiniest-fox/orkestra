/**
 * A goal gate's presses, at the right of its card's header: the one that takes what is on
 * the table, and the refusal the last press earned beside it — the sentence a trak gate's
 * `GatePresses` draws. It draws only where the goal offers its action (`GoalDto.offers`);
 * anything else the person wants of the composer at a gate is said in the chat bar.
 *
 * **A refusal GitHub gave is not drawn here** but in the card's body, where GitHub's lines
 * have the width to wrap — `GateCard`.
 *
 * **A viewer below `drive` gets a line in the press's place** naming who may press it, so
 * the card says why nothing is there rather than looking unanswerable.
 */

import { Check } from "lucide-react"
import type { ReactNode } from "react"
import type { GoalDto, GoalSettingsDto } from "../../../api/types"
import Button from "../../../components/Button"
import type { GoalAct } from "../useGoalAct"
import type { CardAsk, DoneMerge } from "./gate"

const PRIMARY: Record<CardAsk["_tag"], string> = {
  file: "Approve and start",
  plan: "Approve",
  done: "Confirm done",
}

const CONFIRM: Record<DoneMerge["by"], string> = {
  merge: "Confirm and merge",
  pull: "Confirm and open pull request",
}

const GatePresses = ({
  ask,
  offers,
  act,
  limits,
  branch,
  sends,
  drivers,
}: {
  readonly ask: CardAsk
  readonly offers: GoalDto["offers"]
  readonly act: GoalAct
  /** What the person set on the drafted file, sent with its Approve; absent at every other gate. */
  readonly limits: GoalSettingsDto | undefined
  /** The goal branch left on the drafted file, sent beside `limits`; empty is none. */
  readonly branch: string | undefined
  /** What Confirm does with the goal's branch, which the press says; absent, nothing. */
  readonly sends: DoneMerge["by"] | undefined
  /** Who approves in the viewer's stead — `goalLevel`'s; `undefined` for a driver. */
  readonly drivers: string | undefined
}): ReactNode => {
  const take = ask._tag === "done" ? "Confirm" : "Approve"
  return (
    <>
      {act.said === undefined || act.github !== undefined ? undefined : (
        <span role="alert" className="min-w-0 truncate text-sm text-tone-bad">
          {act.said}
        </span>
      )}
      {drivers !== undefined && (
        <span className="min-w-0 truncate text-sm text-fg-muted">
          {`A driver ${take === "Confirm" ? "confirms" : "approves"} this — ${drivers}.`}
        </span>
      )}
      {offers.includes(take) && (
        <Button
          size="sm"
          icon={Check}
          busy={act.isPending}
          disabled={act.disabled}
          onClick={() =>
            act.act(
              take === "Approve" && limits !== undefined
                ? {
                    _tag: take,
                    limits,
                    ...(branch === undefined || branch === "" ? {} : { branch }),
                  }
                : { _tag: take },
            )
          }
        >
          {sends !== undefined && ask._tag === "done" ? CONFIRM[sends] : PRIMARY[ask._tag]}
        </Button>
      )}
    </>
  )
}

export default GatePresses
