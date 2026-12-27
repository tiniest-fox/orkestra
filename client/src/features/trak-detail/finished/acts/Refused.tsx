/**
 * A press's refusal on the finished band, in the engine's words. Apart from `FinishedActs`
 * because a goal's Pull request tab draws the same one.
 */

import type { ReactNode } from "react"

/** The refusal the last press earned, in the header's own shape — plus the files, when a
 *  dirty host checkout is what refused it and the person has to go and act on them. */
const Refused = ({
  said,
  files,
}: {
  readonly said: string | undefined
  readonly files: readonly string[]
}): ReactNode =>
  said === undefined ? null : (
    <div role="alert" className="flex flex-col gap-1 text-sm text-tone-bad">
      <span>{said}</span>
      {files.map((file) => (
        <span key={file} className="truncate pl-2 font-mono text-2xs text-fg-muted">
          {file}
        </span>
      ))}
    </div>
  )

export default Refused
