/**
 * What a drawer says of the project's start, and where. On a desk an open trak's own header
 * says it, since the drawer covers that end of the app bar. On a phone the project's header
 * says it: a host's page keeps its own over the frame, and with no host the app's own stays
 * on screen because the drawer starts below it — `Drawer`'s `underBar`.
 */

import { framed } from "../api/frame"
import { type StartSaid, useStartSaid } from "./useEarlyPage"
import { usePhone } from "./usePhone"

export interface DrawerStart {
  /** What the drawer's own header says; `undefined` where another header says it. */
  readonly start: StartSaid | undefined
  /** Leave the app's own header on screen above the drawer. */
  readonly underBar: boolean
}

export const useDrawerStart = (): DrawerStart => {
  const said = useStartSaid()
  const phone = usePhone()
  return {
    start: phone ? undefined : said,
    underBar: phone && said !== undefined && !framed(),
  }
}
