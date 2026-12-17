/**
 * One file's lines as a change map opens them: its hunks drawn as the Changes tab draws
 * them, cut at `EXCERPT_LINES`, and the way out to the whole file on that tab.
 *
 * **The cap is 48 lines**: enough to
 * read a typical edit in place, short enough that an open file does not push every bucket
 * below it off the page. The rest is one press away rather than drawn.
 *
 * **A file the slice's summary deferred asks for its own lines**, as its card on the
 * Changes tab does and under the same key, so whichever asks first fills both.
 */

import type { ReactNode } from "react"
import { ArrowUpRight } from "lucide-react"
import type { FileChangeDto } from "../../../api/types"
import { capHunks, omittedWords } from "./changes"
import ChangeHunk from "./ChangeHunk"
import { useHighlight } from "./useHighlight"
import { useChangedFile } from "./useChanges"

export const EXCERPT_LINES = 48

const ChangeExcerpt = ({
  trak,
  slice,
  file: sent,
  gutter,
  onOpen,
}: {
  readonly trak: string
  /** The slice the change map was drawn from, which a deferred file's lines are read from. */
  readonly slice: string
  readonly file: FileChangeDto
  readonly gutter: "pair" | "new"
  /** Lands the Changes tab on this file. */
  readonly onOpen: () => void
}): ReactNode => {
  const deferred = sent.omitted === "deferred"
  const asked = useChangedFile(trak, slice, sent.path, deferred)
  const file = asked.file ?? sent
  const painted = useHighlight(file, true)
  const nothing =
    deferred && asked.file === undefined && asked.isError
      ? "Could not read this file's changes."
      : omittedWords(file)
  const { shown, hidden } = capHunks(file.hunks, EXCERPT_LINES)
  return (
    <div className="flex min-w-0 flex-col">
      {nothing === undefined ? (
        <div className="min-w-0 overflow-x-auto border-y border-border bg-surface">
          {shown.map((hunk, i) => (
            // Hunks are positional, carry no id, and a file's diff is replaced whole.
            // oxlint-disable-next-line react/no-array-index-key
            <ChangeHunk key={i} hunk={hunk} gutter={gutter} painted={painted?.[i]} />
          ))}
        </div>
      ) : (
        <p className="border-y border-border bg-surface-2 px-3 py-2 text-sm text-fg-muted">
          {nothing}
        </p>
      )}
      <div className="flex min-w-0 items-center justify-between gap-3 px-3 py-1.5">
        <span className="text-xs text-fg-subtle">
          {hidden > 0
            ? `${String(hidden)} more lines in this file`
            : nothing === undefined
              ? "The whole change to this file"
              : ""}
        </span>
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium whitespace-nowrap text-accent hover:underline max-sm:min-h-11"
        >
          Open in Changes
          <ArrowUpRight size={12} strokeWidth={2.25} aria-hidden />
        </button>
      </div>
    </div>
  )
}

export default ChangeExcerpt
