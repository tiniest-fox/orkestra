/**
 * The Compose tab's own presses, read from one place, as `useBreakOut` reads the bar's: the
 * bar's word to the composer, a waiting mid-step plan's Approve, and a hand-off's Open and
 * Keep — all three for the page's own trak, whose composer the tab talks to.
 *
 * **None reads custody, and the bar is open in every state.** The engine routes the word by
 * where the trak stands — a chat at the composer's own gates, a conversation turn beside
 * anything running, a re-entry at rest — so a turn running is exactly when it is pressed.
 * What shuts the bar is the viewer's level alone, which the page applies with
 * `composeClosed` and by withholding `acts`.
 */

import type { TrakStateDto } from "../../../api/types"
import { modeSettable } from "../controls"
import type { Viewer } from "../viewer"
import type { ComposeActs } from "./TalkView"
import { useApproveMidStep } from "./useApproveMidStep"
import { type Asking, useAskComposer } from "./useAskComposer"
import { useHandOff } from "./useHandOff"

export interface ComposeTalk {
  readonly asking: Asking
  /** Whether the trak is at rest, where a word re-enters it and so needs the driver's level. */
  readonly resting: boolean
  readonly acts: ComposeActs
}

/** Why the Compose bar is shut for this viewer, in the words it shows, or `undefined`. */
export const composeClosed = (
  viewer: Pick<Viewer, "chats" | "drives">,
  resting: boolean,
): string | undefined => {
  if (!viewer.chats) return "You can watch this trak, not talk to it"
  return resting && !viewer.drives ? "You can talk to this trak, not send it back" : undefined
}

export const useComposeTalk = (id: string, state: TrakStateDto | undefined): ComposeTalk => {
  const resting = state !== undefined && !modeSettable(state)
  const asking = useAskComposer(id)
  const approval = useApproveMidStep(id)
  const deciding = useHandOff(id)
  return { asking, resting, acts: { approval, deciding } }
}
