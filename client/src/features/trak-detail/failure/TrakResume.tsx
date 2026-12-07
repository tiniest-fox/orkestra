/**
 * The way out of a stopped trak: the press, what it costs, and why the last one did not
 * land.
 *
 * **Its own file because two surfaces draw it and there must be one account.** `TrakFailure`
 * is the notice a stopped trak gets at a position with a chronology to end; the block
 * `TrakDetailPage` draws at the eight states the *engine* was working at replaces that
 * notice outright — same trak, same position, same press — so a second copy of the button
 * would be a second thing free to drift from the first about what resuming costs and what a
 * refusal says.
 *
 * `quiet` rather than `primary`, and the reason is `TrakFailure`'s: `--color-accent` and
 * `--color-tone-bad` sit two hex digits apart, so a primary button on an error plate is the
 * one-colour-two-labels collision `styles.css` warns about — and a way out of a stuck trak
 * is not the drawer asking a question.
 *
 * **Where a failed turn can be recomposed, the two presses share the row and neither cost
 * is drawn**: Restart's line beside two presses would read as about both, and Recompose's
 * waits in its confirmation. On a phone the two split the row in half. **A step whose CLI
 * could not run adds Change model… last**: on the same row at a desk, and on a full-width
 * row of its own under the pair on a phone.
 */

import type { ReactNode } from "react"
import { RotateCcw } from "lucide-react"
import Button from "../../../components/Button"
import type { NoticeWords, RecomposeWords } from "../../../format/failure"
import { usePhone } from "../../../hooks/usePhone"
import type { SwitchOffer } from "./modelSwitch"
import TrakRecompose from "./TrakRecompose"
import TrakSwitchModel from "./TrakSwitchModel"
import type { ModelSwitching } from "./useSwitchModel"
import type { Resumption } from "./useResume"
import type { FailedRecomposing } from "./useRecomposeFailed"

/** The recompose a failed turn offers beside its restart. */
export interface RecomposeOffer {
  readonly words: RecomposeWords
  readonly recomposing: FailedRecomposing
}

/** The model switch a step whose CLI could not run offers beside the other two. */
export interface SwitchModelOffer {
  readonly offer: SwitchOffer
  /** The model the failed turn ran on. */
  readonly from: string
  readonly switching: ModelSwitching
}

const Restart = ({
  words,
  resumption,
  block,
}: {
  readonly words: NoticeWords
  readonly resumption: Resumption
  readonly block: boolean
}): ReactNode => (
  <Button
    size="sm"
    variant="quiet"
    icon={RotateCcw}
    block={block}
    busy={resumption.isPending}
    disabled={resumption.disabled}
    onClick={resumption.resume}
  >
    {words.press}
  </Button>
)

const Alert = ({ said }: { readonly said: string | undefined }): ReactNode =>
  said === undefined ? undefined : (
    <span role="alert" className="text-sm text-tone-bad">
      {said}
    </span>
  )

const WithRecompose = ({
  words,
  resumption,
  offer,
  switchModel,
}: {
  readonly words: NoticeWords
  readonly resumption: Resumption
  readonly offer: RecomposeOffer
  readonly switchModel: SwitchModelOffer | undefined
}): ReactNode => {
  const phone = usePhone()
  const change =
    switchModel === undefined ? undefined : (
      <TrakSwitchModel
        offer={switchModel.offer}
        from={switchModel.from}
        switching={switchModel.switching}
        phone={phone}
      />
    )
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {/* On a phone the pair shares a row and the switch takes a full-width row of its own. */}
      <div className={phone ? "flex flex-col gap-2" : "flex flex-wrap items-center gap-2"}>
        <div className={phone ? "grid grid-cols-2 gap-2" : "contents"}>
          <Restart words={words} resumption={resumption} block={phone} />
          <TrakRecompose words={offer.words} recomposing={offer.recomposing} phone={phone} />
        </div>
        {change}
      </div>
      <Alert said={resumption.said} />
      {/* A refusal with the confirmation shut — the press landed nowhere to say it. */}
      {offer.recomposing.asking ? undefined : <Alert said={offer.recomposing.said} />}
      {switchModel === undefined || switchModel.switching.asking ? undefined : (
        <Alert said={switchModel.switching.said} />
      )}
    </div>
  )
}

const TrakResume = ({
  words,
  resumption,
  recompose,
  switchModel,
}: {
  /** What the press is called and what it costs — `failureWords` or `stoppedWords`. */
  readonly words: NoticeWords
  /** The hook keyed to the trak this is *about*, which at a spawn's piece is the piece
   *  rather than the page's own trak — `useResume` carries why nothing here may
   *  auto-fire. */
  readonly resumption: Resumption
  /** Where a failed agent or composer turn stopped it, and `undefined` everywhere else. */
  readonly recompose?: RecomposeOffer | undefined
  /** Where a step's CLI could not run, and `undefined` everywhere else. Drawn only beside a recompose. */
  readonly switchModel?: SwitchModelOffer | undefined
}): ReactNode =>
  recompose === undefined ? (
    <div className="flex min-w-0 flex-col gap-1.5">
      {/* Above nothing: the press is the last thing on the plate, so what it costs is
          read beside it rather than under it. */}
      <div className="flex items-center gap-2">
        <Restart words={words} resumption={resumption} block={false} />
        <span className="min-w-0 text-sm text-fg-subtle">{words.says}</span>
      </div>
      <Alert said={resumption.said} />
    </div>
  ) : (
    <WithRecompose
      words={words}
      resumption={resumption}
      offer={recompose}
      switchModel={switchModel}
    />
  )

export default TrakResume
