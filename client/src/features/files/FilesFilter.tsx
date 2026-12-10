/**
 * The filter box under the Files header: what is typed narrows the tree to the paths
 * holding it, ignoring case, and the counts with it. 28px on a desk, the 44px floor on a
 * phone, at 16px there so the phone does not zoom into it.
 */

import type { ReactNode } from "react"
import { Search } from "lucide-react"

const FilesFilter = ({
  query,
  tap,
  onQuery,
}: {
  readonly query: string
  readonly tap: boolean
  readonly onQuery: (query: string) => void
}): ReactNode => (
  <div className={`shrink-0 border-b border-border py-2 ${tap ? "px-4" : "px-3"}`}>
    <label
      className={`flex cursor-text items-center gap-2 rounded-control border border-border bg-surface px-2 ${tap ? "h-11" : "h-7"}`}
    >
      <Search size={13} aria-hidden className="shrink-0 text-fg-subtle" />
      <input
        type="search"
        aria-label="Filter files"
        placeholder="Filter files"
        value={query}
        onChange={(e) => {
          onQuery(e.target.value)
        }}
        className={`min-w-0 flex-1 bg-transparent font-mono text-fg outline-none placeholder:text-fg-subtle ${tap ? "text-base" : "text-sm"}`}
      />
    </label>
  </div>
)

export default FilesFilter
