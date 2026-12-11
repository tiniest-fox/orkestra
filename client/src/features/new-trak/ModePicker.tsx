/**
 * How much of this trak you want to stand at — asked here as it starts, and changeable
 * from the trak's own screen afterwards.
 *
 * **One strip of segments, one per mode, not tiles.** Segments flush inside one edge are
 * answers to one thing. Under the empty trak's field rather than a control beside the
 * send, because the send is a press and this is not.
 *
 * The strip itself is `components/ModeStrip`, which host settings' webhook callers draw
 * too; what is said here is about the band it sits in on New Trak.
 */

import type { ReactNode } from "react"
import type { RunModeDto } from "../../api/types"
import ModeStrip from "../../components/ModeStrip"

const ModePicker = ({
  picked,
  onPick,
}: {
  readonly picked: RunModeDto
  readonly onPick: (picked: RunModeDto) => void
}): ReactNode => (
  // **`pb-1` is half of one gap, and the band below pays the other half** — the
  // `AutoMergeSwitch` row's `pt-1`. The controls under the field sit at one rhythm: 8px
  // from one band down to the next. So the number here is not free — moving either half
  // alone breaks the pair. `pt-3` above it is the strip standing clear of the field.
  <div className="shrink-0 bg-canvas px-4 pb-1 pt-3">
    <ModeStrip picked={picked} onPick={onPick} />
  </div>
)

export default ModePicker
