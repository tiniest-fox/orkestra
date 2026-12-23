/**
 * One copy press's state: a press writes the text, and the answer — copied or failed —
 * stands for `SHOWN_MS` before the press goes back to offering the copy.
 *
 * A hook rather than state in `CopyPress`, because the answer is taken down by a timer,
 * and the presentational kind may not hold one.
 */

import { useEffect, useState } from "react"
import { writeClipboard } from "../api/clipboard"

export type CopyState = "idle" | "copied" | "failed"

const SHOWN_MS = 2000

export const useCopy = (text: string): { readonly state: CopyState; readonly copy: () => void } => {
  const [state, setState] = useState<CopyState>("idle")
  useEffect(() => {
    if (state === "idle") return undefined
    const timer = setTimeout(() => {
      setState("idle")
    }, SHOWN_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [state])
  return {
    state,
    copy: () => {
      void (async () => {
        setState((await writeClipboard(text)) ? "copied" : "failed")
      })()
    },
  }
}
