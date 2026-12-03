/**
 * The notice up over the git bar, whichever `risenOf` chose: a problem's, with its way
 * through, or the automatic fetch's pull. The strip floats it in a dialog; the dock draws
 * it `tap`, as the row above the band.
 */

import type { ReactNode } from "react"
import type { StartBlock } from "../../../slots"
import GitNotice from "./GitNotice"
import GitPulledNotice from "./GitPulledNotice"
import type { GitRisen as Risen, GitView } from "./gitView"
import type { GitBar } from "./useGitBar"

const GitRisen = ({
  risen,
  view,
  bar,
  tap,
  resolveOff,
}: {
  readonly risen: Risen
  readonly view: GitView
  readonly bar: GitBar
  /** The phone's row: presses at the 44px floor. */
  readonly tap: boolean
  /** The host's answer where New Trak's every choice is blocked — Resolve in a Trak is off. */
  readonly resolveOff: StartBlock | undefined
}): ReactNode =>
  risen._tag === "Problem" ? (
    <GitNotice
      problem={risen.problem}
      idle={view.idle}
      tap={tap}
      fix={bar.fix}
      dismiss={bar.dismiss}
      resolveOff={resolveOff}
    />
  ) : (
    <GitPulledNotice pulled={risen.pulled} tap={tap} dismiss={bar.dismissPulled} />
  )

export default GitRisen
