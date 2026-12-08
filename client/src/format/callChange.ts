/**
 * What a run's calls changed, read off the `change` each call's outcome carries: one
 * call's counts, and a run's as the sum of its calls'.
 */

import type { CallChangeDto, ToolEntryDto, TranscriptEntryDto } from "../api/types"

/** What the call `call` changed, from the outcome answering it, where that says. */
export const changeOn = (
  group: readonly TranscriptEntryDto[],
  call: string | undefined,
): CallChangeDto | undefined => {
  if (call === undefined) return undefined
  const outcome = group.find((e) => e._tag === "Note" && e.call === call)
  return outcome?._tag === "Note" ? outcome.change : undefined
}

/** The paths an edit names: every one where it changed several, else its `detail`. */
const namedPaths = (call: ToolEntryDto): readonly string[] | undefined => {
  if (call.kind !== "Edit" && call.kind !== "Write") return undefined
  if (call.paths !== undefined) return call.paths
  return call.detail === undefined ? undefined : [call.detail]
}

/**
 * What the run made of `calls` changed: their lines summed, and their files counted once
 * each. `undefined` where no call in it says it changed anything.
 *
 * **Lines add up and files do not.** Three edits to one file are three sets of lines and
 * one file, so a call that names its paths is counted by path. A call that names none
 * adds its own count, which can count a file twice; it is the only count it has.
 */
export const runChange = (
  group: readonly TranscriptEntryDto[],
  calls: readonly ToolEntryDto[],
): CallChangeDto | undefined => {
  let added = 0
  let removed = 0
  let unnamed = 0
  const paths = new Set<string>()
  let any = false
  for (const call of calls) {
    const change = changeOn(group, call.call)
    if (change === undefined) continue
    any = true
    added += change.added
    removed += change.removed
    const named = namedPaths(call)
    if (named === undefined) unnamed += change.files
    else for (const path of named) paths.add(path)
  }
  return any ? { added, removed, files: paths.size + unnamed } : undefined
}
