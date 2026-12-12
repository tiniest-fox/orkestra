/**
 * The third way out of a step whose CLI could not run: pick a model on another CLI and run
 * the step again on it, with no recompose. The plan is not opened, and only this step
 * moves — a later step on the same CLI is switched the same way when it fails.
 *
 * **`TrakRecompose`'s shape**: a quiet press on the plate, and what it costs in the
 * confirmation it opens — `ConfirmSheet` on a phone, a panel anchored under the press at a
 * desk. The model list is the confirmation's field, so the picker is a confirmation with
 * a choice in it rather than a menu that spends on a tap.
 *
 * **The failed CLI's rows are drawn and turned off**, each labeled with the cause —
 * `modelSwitch.ts` says why. Where one model can be picked, a sentence replaces the list.
 */

import type { KeyboardEvent, ReactNode } from "react"
import { Check, ChevronDown, Lock, Shuffle } from "lucide-react"
import Button from "../../../components/Button"
import ConfirmSheet from "../../../components/ConfirmSheet"
import Confirmation from "../../../components/Confirmation"
import { bareName, cliGlyph } from "../../../format/modelName"
import { type SwitchOffer, type SwitchRow, switchWords } from "./modelSwitch"
import type { ModelSwitching } from "./useSwitchModel"

/** One model: the CLI's mark, its bare name, and the cause where it cannot be picked. */
const Row = ({
  row,
  chosen,
  onPick,
}: {
  readonly row: SwitchRow
  readonly chosen: boolean
  readonly onPick: (model: string) => void
}): ReactNode => {
  const Glyph = cliGlyph(row.model)
  return (
    <button
      type="button"
      role="radio"
      aria-checked={chosen}
      disabled={row.off !== undefined}
      onClick={() => {
        onPick(row.model)
      }}
      className={`flex min-h-8 w-full items-center gap-2 rounded-control px-2 text-left text-base text-fg max-sm:min-h-11 hover:bg-hover-bare disabled:cursor-not-allowed disabled:opacity-45 ${chosen ? "bg-hover-row" : ""}`}
    >
      {/* oxlint-disable-next-line react/static-components -- a module-level icon picked by a pure function; nothing is created here */}
      <Glyph size={13} aria-hidden className="shrink-0 text-fg-subtle" />
      <span className={`font-mono ${chosen ? "font-medium text-accent" : ""}`}>
        {bareName(row.model)}
      </span>
      {row.off !== undefined && (
        <span className="min-w-0 truncate text-sm text-fg-subtle">{row.off}</span>
      )}
      {chosen && <Check size={13} aria-hidden className="ml-auto shrink-0 text-accent" />}
    </button>
  )
}

/** The list, or the sentence in its place, and what the pick does past this step. */
const Choice = ({
  offer,
  model,
  words,
  onPick,
}: {
  readonly offer: SwitchOffer
  readonly model: string
  readonly words: ReturnType<typeof switchWords>
  readonly onPick: (model: string) => void
}): ReactNode => (
  <div className="flex min-w-0 flex-col gap-1">
    {words.only === undefined ? (
      <div role="radiogroup" aria-label="Model" className="flex flex-col">
        {offer.rows.map((row) => (
          <Row key={row.model} row={row} chosen={row.model === model} onPick={onPick} />
        ))}
      </div>
    ) : (
      <p className="text-sm text-fg-muted">{words.only}</p>
    )}
    {(words.follow !== undefined || words.over !== undefined) && (
      <div className="mt-1 flex flex-col gap-1 border-t border-border pt-2 text-sm text-fg-subtle">
        {words.follow !== undefined && (
          <span className="flex items-center gap-1.5">
            <Lock size={11} aria-hidden className="shrink-0" />
            {words.follow}
          </span>
        )}
        {words.over !== undefined && <span className="text-tone-waiting">{words.over}</span>}
      </div>
    )}
  </div>
)

const TrakSwitchModel = ({
  offer,
  from,
  switching,
  phone,
}: {
  readonly offer: SwitchOffer
  /** The model the failed turn ran on. */
  readonly from: string
  readonly switching: ModelSwitching
  readonly phone: boolean
}): ReactNode => {
  // A pick the list no longer offers — a reload of `models.yaml` under an open picker —
  // falls back to the default rather than sending a model the engine would refuse.
  const model =
    switching.picked !== undefined && offer.runnable.includes(switching.picked)
      ? switching.picked
      : offer.first
  const words = switchWords(offer, from, model)
  const ask = {
    heading: words.heading,
    press: words.send,
    tone: "primary" as const,
    icon: Shuffle,
    field: <Choice offer={offer} model={model} words={words} onPick={switching.pick} />,
    busy: switching.isPending,
    disabled: switching.disabled,
    said: switching.said,
    onCancel: switching.cancel,
    onConfirm: () => {
      switching.send(model)
    },
  }
  return (
    <span className="relative flex min-w-0 sm:inline-flex">
      <Button
        size="sm"
        variant="quiet"
        icon={Shuffle}
        trailing={phone ? undefined : ChevronDown}
        block={phone}
        disabled={switching.disabled}
        onClick={switching.open}
      >
        {words.press}
      </Button>
      {switching.asking && phone && <ConfirmSheet {...ask}>{words.says}</ConfirmSheet>}
      {switching.asking && !phone && (
        /* Escape is the wrapper's, as at `TrakRecompose`. */
        <div
          role="dialog"
          aria-label={words.heading}
          className="absolute top-full left-0 z-10 mt-1 w-fit rounded-surface border border-border bg-surface shadow-modal"
          onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
            if (event.key === "Escape") switching.cancel()
          }}
        >
          <Confirmation {...ask}>{words.says}</Confirmation>
        </div>
      )}
    </span>
  )
}

export default TrakSwitchModel
