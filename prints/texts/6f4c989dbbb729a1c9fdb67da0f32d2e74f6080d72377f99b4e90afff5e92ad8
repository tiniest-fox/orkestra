/**
 * The project's tree as the browser draws it: the rows on screen, given which folders are
 * open. `format/fileTree` builds the nesting — folders before files, a chain of lone
 * folders folded into one row — and this walks it, stopping at every shut folder.
 *
 * A folded folder has no path of its own in that tree, so the walk builds one from its
 * parent's and its label: `src/app` for a row labelled `src/app` at the top, and that is
 * the name the open set holds.
 *
 * Each folder row carries its counts and its share of every file passed in, and each file
 * row its size, so the view draws a row without asking anything else.
 */

import { fileTree, type TreeNode } from "../../format/fileTree"
import { countsOf, type FolderCounts, type SizedPath } from "./treeCounts"

export type BrowseRow =
  | {
      readonly kind: "dir"
      readonly path: string
      readonly label: string
      readonly depth: number
      readonly open: boolean
      readonly counts: FolderCounts
      /** The files beneath it over every file in the tree, from 0 to 1. */
      readonly share: number
    }
  | {
      readonly kind: "file"
      readonly path: string
      readonly label: string
      readonly depth: number
      readonly bytes: number
    }

interface Walk {
  readonly open: ReadonlySet<string>
  readonly total: number
  readonly out: BrowseRow[]
}

const walk = (nodes: readonly TreeNode<SizedPath>[], parent: string, at: Walk): void => {
  for (const node of nodes) {
    if (node.kind === "file") {
      at.out.push({
        kind: "file",
        path: node.file.path,
        label: node.label,
        depth: node.depth,
        bytes: node.file.bytes,
      })
      continue
    }
    const path = parent === "" ? node.label : `${parent}/${node.label}`
    const isOpen = at.open.has(path)
    const counts = countsOf(node.children)
    at.out.push({
      kind: "dir",
      path,
      label: node.label,
      depth: node.depth,
      open: isOpen,
      counts,
      share: at.total === 0 ? 0 : counts.beneath / at.total,
    })
    if (isOpen) walk(node.children, path, at)
  }
}

export const browseRows = (
  files: readonly SizedPath[],
  open: ReadonlySet<string>,
): readonly BrowseRow[] => {
  const out: BrowseRow[] = []
  walk(fileTree(files), "", { open, total: files.length, out })
  return out
}

/**
 * Every folder a file sits under, outermost first — what opening that file has to open so
 * its row is on screen. Each prefix, because a folded row's path is one of them and the
 * others cost nothing in the set.
 */
export const foldersOf = (path: string): readonly string[] => {
  const parts = path.split("/").slice(0, -1)
  return parts.map((_, at) => parts.slice(0, at + 1).join("/"))
}

/**
 * The folders open while a filter is typed: every one that holds a match, on top of the
 * ones the person opened, so each match is on screen.
 */
export const openFor = (
  files: readonly SizedPath[],
  query: string,
  open: ReadonlySet<string>,
): ReadonlySet<string> =>
  query.trim() === "" ? open : new Set([...open, ...files.flatMap((f) => foldersOf(f.path))])
