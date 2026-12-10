/**
 * The project's tree: a folder opens and shuts, a file is a press that opens it. The file
 * on screen is marked. Folders before files, and a chain of lone folders is one row —
 * `browseTree`. On a phone each row clears the 44px floor.
 *
 * A folder row ends in a pill of its direct child folders and files, open or shut, and
 * draws a thin line along its foot whose length is its share of every file in the tree —
 * the bulk shows without reading a number. A file row ends in its size. Both are drawn
 * for the eye and read to a screen reader as the row's description, so the press is still
 * named by the row's label alone.
 */

import type { ReactNode } from "react"
import { ChevronDown, ChevronRight, File, Folder } from "lucide-react"
import { sizeOf } from "../../format/size"
import type { BrowseRow } from "./browseTree"
import FolderBadge from "./FolderBadge"
import { countWords } from "./treeCounts"

/** The panel's 8px, then 14px a level. */
const indentPx = (depth: number): number => 8 + depth * 14

/** An id per row for its description; a path can hold a space, which an id list cannot. */
const describedId = (row: BrowseRow): string => `files-${row.kind}-${encodeURIComponent(row.path)}`

const FileTreeView = ({
  rows,
  selected,
  tap,
  onFolder,
  onFile,
}: {
  readonly rows: readonly BrowseRow[]
  readonly selected: string | undefined
  readonly tap: boolean
  readonly onFolder: (path: string) => void
  readonly onFile: (path: string) => void
}): ReactNode => (
  <ul aria-label="Project files" className="flex flex-col py-1">
    {rows.map((row) => {
      const folder = row.kind === "dir"
      const Chevron = folder && row.open ? ChevronDown : ChevronRight
      const here = row.path === selected
      const described = folder ? countWords(row.counts) : sizeOf(row.bytes)
      return (
        <li key={`${row.kind}:${row.path}`} className="relative">
          {folder && (
            // The track starts where the row's name does, so the line reads as the folder's.
            <span
              aria-hidden
              className={`pointer-events-none absolute inset-y-0 ${tap ? "right-4" : "right-2"}`}
              style={{ left: indentPx(row.depth) }}
            >
              <span
                className="absolute bottom-0 left-0 h-0.5 rounded-pill bg-fg-subtle/40"
                style={{ width: `${String(row.share * 100)}%` }}
              />
            </span>
          )}
          <span id={describedId(row)} className="sr-only">
            {described}
          </span>
          <button
            type="button"
            aria-expanded={folder ? row.open : undefined}
            aria-current={here ? "true" : undefined}
            aria-describedby={describedId(row)}
            onClick={() => {
              if (folder) onFolder(row.path)
              else onFile(row.path)
            }}
            style={{ paddingLeft: indentPx(row.depth) }}
            className={`flex w-full min-w-0 items-center gap-1.5 text-left font-mono text-sm ${tap ? "min-h-11 pr-4" : "h-6 pr-2"} ${here ? "bg-surface-2 text-fg" : "text-fg hover:bg-hover-row"}`}
          >
            {folder ? (
              <Chevron size={12} aria-hidden className="shrink-0 text-fg-subtle" />
            ) : (
              <span aria-hidden className="w-3 shrink-0" />
            )}
            {folder ? (
              <Folder size={13} aria-hidden className="shrink-0 text-fg-subtle" />
            ) : (
              <File size={13} aria-hidden className="shrink-0 text-fg-subtle" />
            )}
            <span className={`min-w-0 flex-1 truncate ${folder ? "text-fg-muted" : ""}`}>
              {row.label}
            </span>
            {folder ? (
              <FolderBadge counts={row.counts} />
            ) : (
              <span aria-hidden className="shrink-0 pl-2 text-2xs text-fg-subtle tabular-nums">
                {described}
              </span>
            )}
          </button>
        </li>
      )
    })}
  </ul>
)

export default FileTreeView
