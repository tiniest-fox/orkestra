/**
 * Deletes this project's remembered trak list once its engine refuses the session. Read by
 * the gate, which asks, and by the list, whose own read may be refused before the gate's
 * next poll.
 */

import { useEffect } from "react"
import { basePath } from "../base"
import { forgetTrakListCopy } from "../api/trakListCopy"

export const useForgetTrakList = (refused: boolean): void => {
  useEffect(() => {
    if (refused) forgetTrakListCopy(basePath(document.baseURI))
  }, [refused])
}
