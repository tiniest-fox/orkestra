/**
 * A server request's answers, in the footer of the card quoting the agent's reason: Carry on
 * without it, quiet, and the host's Connect, which the `ServerConnect` slot draws. Either
 * resumes the step's session.
 *
 * **With no host the slot draws nothing**, so the question becomes the one the remaining
 * press answers — *Carry on without Slack?* — and nothing marks the empty slot. The left of
 * the row asks the question, and the refusal the last press earned takes its place. On a
 * phone the question takes its own line and the presses stack at full width, Carry on
 * above Connect.
 */

import type { ReactNode } from "react"
import { ArrowRight } from "lucide-react"
import type { TrakDetailDto } from "../../../../api/types"
import Button from "../../../../components/Button"
import { ServerConnect, serverConnectOffered } from "../../../../slots"

/** The press that answers a server request, as the page's acting hook hands it in. */
export interface AnsweringServer {
  /** Connected, or carry on without it. Silently does nothing while disabled. */
  readonly send: (connected: boolean) => void
  /**
   * The answer in flight — `true` connected, `false` carry on without it — or `undefined`
   * when none is. Which one, rather than whether, so the spinner sits on the press that sent
   * it: a Connect finishing would otherwise spin Carry on without it.
   */
  readonly pending: boolean | undefined
  /** Set while an answer is in flight and while something drives the trak. */
  readonly disabled: boolean
  /** Why the last press did not land, in a sentence. `undefined` when none has failed. */
  readonly said: string | undefined
}

const ServerRequestPresses = ({
  trak,
  server,
  answering,
}: {
  readonly trak: TrakDetailDto
  readonly server: string
  readonly answering: AnsweringServer
}): ReactNode => (
  <>
    {answering.said === undefined ? (
      <span className="mr-auto text-sm text-fg-muted max-sm:w-full">
        {serverConnectOffered ? `Connect your ${server} account?` : `Carry on without ${server}?`}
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
      <ServerConnect
        trak={trak}
        server={server}
        disabled={answering.disabled}
        busy={answering.pending === true}
        onConnected={() => {
          answering.send(true)
        }}
      />
    </span>
  </>
)

export default ServerRequestPresses
