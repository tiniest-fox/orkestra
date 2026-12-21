/**
 * The card's plate for `origin` naming no default branch, under anything else the card
 * says: amber, its title and sentence, and Set from origin where `origin` has a branch to
 * name. Where it has none, the plate points at Publish, which is the bar's own action.
 * The phone's sheet draws the press `tap`, above its action rows.
 */

import type { ReactNode } from "react"
import { Signpost, TriangleAlert } from "lucide-react"
import { toneFill, toneInk } from "../../../format/tone"
import GitFixPress from "./GitFixPress"
import type { GitOriginHead } from "./gitView"

const GitOriginPlate = ({
  said,
  idle,
  tap,
  onPress,
}: {
  readonly said: GitOriginHead
  /** Nothing is running, so the press may be pressed. */
  readonly idle: boolean
  readonly tap: boolean
  readonly onPress: () => void
}): ReactNode => (
  <div className={`flex flex-col gap-2 rounded-control px-3 py-2 ${toneFill[said.tone]}`}>
    <div className={`flex items-start gap-2 ${toneInk[said.tone]}`}>
      <TriangleAlert size={13} aria-hidden className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <div className="text-sm font-medium">{said.title}</div>
        <div className="mt-0.5 text-sm break-words text-fg-muted">{said.body}</div>
      </div>
    </div>
    {said.press && (
      <GitFixPress
        glyph={Signpost}
        label="Set from origin"
        tone={said.tone}
        tap={tap}
        disabled={!idle}
        busy={said.asking ? "Asking origin…" : undefined}
        onClick={onPress}
      />
    )}
  </div>
)

export default GitOriginPlate
