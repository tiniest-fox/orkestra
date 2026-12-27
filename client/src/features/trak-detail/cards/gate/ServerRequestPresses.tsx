/**
 * A server request's answers, in the footer of the card quoting the agent's reason: Carry on
 * without it, quiet, and the host's Connect, which the `ServerConnect` slot draws. Either
 * resumes the session that asked.
 *
 * **With no host there is no slot to draw**, so the question becomes the one the remaining
 * press answers — *Carry on without Slack?* — and nothing marks the missing press. The left of
 * the row asks the question, and the refusal the last press earned takes its place. On a
 * phone the question takes its own line and the presses stack at full width, Carry on
 * above Connect.
 */

import type { ReactNode } from "react"
import { ArrowRight } from "lucide-react"
import type { GoalDto, TrakDetailDto } from "../../../../api/types"
import Button from "../../../../components/Button"
import { ServerConnect } from "../../../../slots"
import type { AnsweringServer } from "../../useAnswerServer"

const ServerRequestPresses = ({
  asker,
  server,
  answering,
}: {
  /** What asked, which the host's Connect is handed. */
  readonly asker: { readonly trak: TrakDetailDto } | { readonly goal: GoalDto }
  readonly server: string
  readonly answering: AnsweringServer
}): ReactNode => (
  <>
    {answering.said === undefined ? (
      <span className="mr-auto text-sm text-fg-muted max-sm:w-full">
        {ServerConnect === undefined
          ? `Carry on without ${server}?`
          : `Connect your ${server} account?`}
      </span>
    ) : (
      <span role="alert" className="mr-auto min-w-0 text-sm text-tone-bad max-sm:w-full">
        {answering.said}
      </span>
    )}
    <span className="flex gap-2 max-sm:w-full max-sm:flex-col max-sm:[&>*]:w-full">
      <Button
        variant="quiet"
        icon={ArrowRight}
        busy={answering.pending === false}
        disabled={answering.disabled}
        onClick={() => {
          answering.send(false)
        }}
      >
        Carry on without it
      </Button>
      {ServerConnect === undefined ? undefined : (
        <ServerConnect
          {...asker}
          server={server}
          disabled={answering.disabled}
          busy={answering.pending === true}
          onConnected={() => {
            answering.send(true)
          }}
        />
      )}
    </span>
  </>
)

export default ServerRequestPresses
