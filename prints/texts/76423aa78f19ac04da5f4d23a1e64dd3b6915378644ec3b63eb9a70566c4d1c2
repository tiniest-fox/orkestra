// logic: what one call changed, counted the way `git diff --numstat` counts it.

import type { CallChange } from "../types/provider-event.js"

/** Added and removed lines, before a file count is put beside them. */
interface Lines {
  readonly added: number
  readonly removed: number
}

const NONE: Lines = { added: 0, removed: 0 }

const plus = (a: Lines, b: Lines): Lines => ({
  added: a.added + b.added,
  removed: a.removed + b.removed,
})

/**
 * The lines a whole file's text holds: `alpha\nbeta\n` is two, and so is `alpha\nbeta`.
 * The final newline ends the last line rather than starting another, which is how
 * numstat counts a file that was created or deleted.
 */
export const contentLines = (text: string): number => {
  if (text === "") return 0
  const breaks = text.split("\n").length - 1
  return text.endsWith("\n") ? breaks : breaks + 1
}

/**
 * The added and removed lines among a hunk's body lines, each carrying its prefix — `+`,
 * `-`, a space for context, or `\` for *no newline at end of file*, which counts as
 * nothing.
 */
export const hunkLines = (lines: readonly string[]): Lines =>
  lines.reduce<Lines>(
    (sum, line) =>
      line.startsWith("+")
        ? { added: sum.added + 1, removed: sum.removed }
        : line.startsWith("-")
          ? { added: sum.added, removed: sum.removed + 1 }
          : sum,
    NONE,
  )

/**
 * The added and removed lines of one file's unified diff, as text.
 *
 * **Only lines after the first `@@` are read**, because the header above it is `--- a/x`
 * and `+++ b/x`, which a prefix count would take for a removed line and an added one. In a
 * hunk every body line opens with its prefix, so a line opening `@@` there can only be
 * the next hunk's header.
 */
export const diffLines = (diff: string): Lines => {
  const lines = diff.split("\n")
  const first = lines.findIndex((line) => line.startsWith("@@"))
  if (first === -1) return NONE
  return hunkLines(lines.slice(first).filter((line) => !line.startsWith("@@")))
}

/** One file's counts as a call's change. */
export const oneFile = (lines: Lines): CallChange => ({ ...lines, files: 1 })

/** Several files' counts as one call's change. */
export const severalFiles = (each: readonly Lines[]): CallChange => ({
  ...each.reduce(plus, NONE),
  files: each.length,
})

/** One numstat count: `-` for a binary file, which adds no lines. */
const numstatCount = (n: string): number => {
  const parsed = Number.parseInt(n, 10)
  return Number.isNaN(parsed) ? 0 : parsed
}

/**
 * `git diff-tree --numstat`'s lines as a call's change: each is `added`, `removed` and
 * the path, split by tabs, and a binary file writes `-` for both counts and adds no lines.
 * `undefined` where no file changed, which is a call that changed nothing.
 */
export const numstatChange = (lines: readonly string[]): CallChange | undefined => {
  const each = lines.flatMap((line) => {
    const [added, removed] = line.split("\t")
    if (added === undefined || removed === undefined || !line.includes("\t")) return []
    return [{ added: numstatCount(added), removed: numstatCount(removed) }]
  })
  return each.length === 0 ? undefined : severalFiles(each)
}
