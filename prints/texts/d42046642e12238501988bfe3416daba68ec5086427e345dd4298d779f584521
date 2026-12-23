/**
 * What the Files panel says about how much there is: each folder's direct children, the
 * files beneath it at any depth, the project's totals, and which files a typed filter
 * keeps. Every count is over the files passed in, so a filtered tree counts only what it
 * shows.
 *
 * Kind `pure`.
 */

import type { ProjectFilesDto } from "../../api/types"
import type { TreeNode } from "../../format/fileTree"

/** One file the tree lists, with its size on disk. */
export interface SizedPath {
  readonly path: string
  readonly bytes: number
}

/** Folders and files, counted apart. */
export interface Counts {
  readonly folders: number
  readonly files: number
}

/** A folder's direct children, and how many files sit beneath it at any depth. */
export interface FolderCounts extends Counts {
  readonly beneath: number
}

/** The wire's two lists as one, pairing each path with the size at its place. */
export const sizedPaths = (files: ProjectFilesDto): readonly SizedPath[] =>
  files.paths.map((path, at) => ({ path, bytes: files.bytes[at] ?? 0 }))

/** The files whose path holds `query`, ignoring case. A blank query keeps every one. */
export const matching = (files: readonly SizedPath[], query: string): readonly SizedPath[] => {
  const needle = query.trim().toLowerCase()
  if (needle === "") return files
  return files.filter((file) => file.path.toLowerCase().includes(needle))
}

/** Every folder that holds one of `paths`, however deep, and the files themselves. */
export const totals = (paths: readonly string[]): Counts => {
  const folders = new Set<string>()
  for (const path of paths) {
    for (let at = path.indexOf("/"); at !== -1; at = path.indexOf("/", at + 1))
      folders.add(path.slice(0, at))
  }
  return { folders: folders.size, files: paths.length }
}

const beneath = (nodes: readonly TreeNode<SizedPath>[]): number =>
  nodes.reduce((n, node) => n + (node.kind === "file" ? 1 : beneath(node.children)), 0)

/**
 * A folder row's counts, from the children `format/fileTree` gives it. A folded row's
 * children are its last folder's, so `.agents/skills` counts what is in `skills`.
 */
export const countsOf = (children: readonly TreeNode<SizedPath>[]): FolderCounts => ({
  folders: children.filter((node) => node.kind === "dir").length,
  files: children.filter((node) => node.kind === "file").length,
  beneath: beneath(children),
})

const counted = (n: number, one: string, many: string): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`

/** "2 folders · 3 files", or one half where the other is zero. */
export const countWords = (counts: Counts): string =>
  [
    ...(counts.folders > 0 ? [counted(counts.folders, "folder", "folders")] : []),
    ...(counts.files > 0 ? [counted(counts.files, "file", "files")] : []),
  ].join(" · ")

/** The project's total as the header writes it, both halves even where one is zero. */
export const totalWords = (counts: Counts): string =>
  `${counted(counts.folders, "folder", "folders")} · ${counted(counts.files, "file", "files")}`

/** The totals of what the tree shows under `query`, or nothing before the list answers. */
export const shownTotals = (
  files: ProjectFilesDto | undefined,
  query: string,
): Counts | undefined =>
  files === undefined ? undefined : totals(matching(sizedPaths(files), query).map((f) => f.path))
