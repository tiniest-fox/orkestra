/**
 * The Compose tab's own presses, read from one place, as `useBreakOut` reads the bar's: the
 * bar's word to the composer, a waiting mid-step plan's Approve, and a hand-off's Open and
 * Keep — all three for the page's own trak, whose composer the tab talks to.
 *
 * **None reads custody.** Each goes beside the drive rather than starting one, so a turn
 * running is exactly when each is pressed: the engine keeps the word for a conversation
 * turn, applies the waiting plan's fate to the running step, and opens or keeps a hand-off
 * on its own. What shuts the bar here is the trak at rest; the viewer's level is the
 * page's to apply, which it does with `composeClosed` and by withholding `acts`.
 */

import type { TrakStateDto } from "../../../api/types"
import { modeSettable } from "../controls"
import { useApprove } from "../useApprove"
import type { Viewer } from "../viewer"
import type { ComposeActs } from "./TalkView"
import { type Asking, useAskComposer } from "./useAskComposer"
import { useHandOff } from "./useHandOff"

export interface ComposeTalk {
  readonly asking: Asking
  /** Why the bar is shut for the trak alone — at rest — or `undefined`. */
  readonly closed: string | undefined
  readonly acts: ComposeActs
}

/** Why the Compose bar is shut for this viewer, in the words it shows, or `undefined`. */
export const composeClosed = (viewer: Viewer, talk: ComposeTalk): string | undefined =>
  viewer.chats ? talk.closed : "You can watch this trak, not talk to it"

export const useComposeTalk = (id: string, state: TrakStateDto | undefined): ComposeTalk => {
  const closed =
    state !== undefined && !modeSettable(state) ? "The trak has ended — nothing to ask" : undefined
  const asking = useAskComposer(id, closed !== undefined)
  // `false` for custody: the route applies the plan beside the running step's drive.
  const approval = useApprove(id, false)
  const deciding = useHandOff(id)
  return { asking, closed, acts: { approval, deciding } }
}
