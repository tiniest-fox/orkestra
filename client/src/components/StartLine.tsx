/**
 * What a bar says while the project's engine starts under a page already drawn: a 2px line
 * over the bar's bottom border, and a word beside the project's name. `Rule` in `StateBand`
 * is the same segment on a band.
 *
 * The line lies on its bar's lower edge, so the bar around it is positioned. `started` is both
 * fading, for as long as `useStartSaid` answers it; with reduced motion they go at once.
 */

import type { ReactNode } from "react"
import type { StartSaid } from "../hooks/useEarlyPage"

const LEAVING = "animate-leave motion-reduce:hidden"

/** The word, which is the whole of what a screen reader is told. */
export const StartWord = ({ said }: { readonly said: StartSaid }): ReactNode => (
  <span
    role="status"
    aria-hidden={said === "started"}
    className={`shrink-0 text-xs font-medium whitespace-nowrap ${said === "failed" ? "text-tone-bad" : "text-tone-working"} ${said === "started" ? LEAVING : ""}`}
  >
    {said === "failed" ? "Did not start" : "Starting…"}
  </span>
)

const StartLine = ({ said }: { readonly said: StartSaid }): ReactNode => (
  <span
    aria-hidden
    className={`pointer-events-none absolute inset-x-0 -bottom-px h-0.5 overflow-hidden ${said === "failed" ? "bg-tone-bad" : ""} ${said === "started" ? LEAVING : ""}`}
  >
    {said !== "failed" && (
      <span className="absolute inset-y-0 w-1/3 animate-advance bg-taper text-tone-working motion-reduce:left-[33.5%] motion-reduce:animate-none" />
    )}
  </span>
)

export default StartLine
