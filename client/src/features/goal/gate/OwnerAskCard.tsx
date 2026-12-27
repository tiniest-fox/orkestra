/**
 * The composer asking the goal's owner for a server, on the cards a trak's step uses: the
 * request and its presses to the owner, and only whose answer it waits on to anyone else.
 *
 * **An answered ask draws nothing for anyone else**: their detail holds no request to make a
 * record from, and the line after it says the owner answered.
 */

import type { ReactNode } from "react"
import type { GoalDto, GoalServerRequestDto } from "../../../api/types"
import ServerRequestPresses from "../../trak-detail/cards/gate/ServerRequestPresses"
import OwnerWaitCard from "../../trak-detail/cards/OwnerWaitCard"
import ServerRequestCard from "../../trak-detail/cards/ServerRequestCard"
import type { GoalAct } from "../useGoalAct"
import { answeringServerOf } from "./gate"

const OwnerAskCard = ({
  goal,
  request,
  live,
  owner,
  act,
}: {
  readonly goal: GoalDto
  /** What was asked for, which only the owner's detail holds — `requestOf`. */
  readonly request: GoalServerRequestDto | undefined
  /** The goal stands at this ask now — `asksNow`. */
  readonly live: boolean
  /** The owner's login, off the access answer; `undefined` where it names none. */
  readonly owner: string | undefined
  readonly act: GoalAct
}): ReactNode => {
  if (request !== undefined)
    return (
      <ServerRequestCard
        request={request}
        asker="goal"
        actions={
          live ? (
            <ServerRequestPresses
              asker={{ goal }}
              server={request.server}
              answering={answeringServerOf(act)}
            />
          ) : undefined
        }
        connected={request.connected}
      />
    )
  return live && owner !== undefined ? <OwnerWaitCard owner={owner} asker="goal" /> : undefined
}

export default OwnerAskCard
