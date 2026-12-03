/**
 * The automatic fetch's fast-forward, said once: how many commits came down and from
 * where, so files never change under an editor without a word. The strip floats it over
 * the bar's right end where a problem's notice would be; the phone's dock draws it `tap`,
 * as a row above the band. It holds nothing to press but its dismiss.
 */

import type { ReactNode } from "react"
import { X } from "lucide-react"
import { toneInk } from "../../../format/tone"
import { GIT_GLYPH } from "./GitAction"
import type { GitPulled } from "./gitView"

const Glyph = GIT_GLYPH.pull

const GitPulledNotice = ({
  pulled,
  tap,
  dismiss,
}: {
  readonly pulled: GitPulled
  /** The phone's row: the dismiss at the 44px floor. */
  readonly tap: boolean
  readonly dismiss: () => void
}): ReactNode => (
  <div role="status" className={`flex items-start gap-2 ${toneInk.good}`}>
    <Glyph size={13} aria-hidden className="mt-0.5 shrink-0" />
    <div className="min-w-0 flex-1">
      <div className="text-sm font-medium break-words">{pulled.title}</div>
      <div className="mt-0.5 text-sm break-words text-fg-muted">{pulled.body}</div>
    </div>
    <button
      type="button"
      aria-label="Dismiss"
      onClick={dismiss}
      className={`-mt-1 -mr-1 flex shrink-0 items-center justify-center rounded-control text-fg-muted transition-colors hover:bg-hover-bare ${tap ? "size-11" : "size-6"}`}
    >
      <X size={13} aria-hidden />
    </button>
  </div>
)

export default GitPulledNotice
