/**
 * What a run's calls changed, read off the `change` each call's outcome carries: one
 * call's counts, and a run's as the sum of its calls'.
 */

import type { CallChangeDto, ToolEntryDto, TranscriptEntryDto } from "../api/types"

/** The outcome answering the call `call`, where one has arrived. */
const outcomeOf = (group: readonly TranscriptEntryDto[], call: string | undefined) => {
  if (call === undefined) return undefined
  const outcome = group.find((e) => e._tag === "Note" && e.call === call)
  return outcome?._tag === "Note" ? outcome : undefined
}

/** What the call `call` changed, from the outcome answering it, where that says. */
export const changeOn = (
  group: readonly TranscriptEntryDto[],
  call: string | undefined,
): CallChangeDto | undefined => outcomeOf(group, call)?.change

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
 *
 * **An overlapped call's own count is left out, and its set's `shared` count is added
 * instead**, on whichever outcome carries it: the set's count already holds what every
 * call in it wrote, so adding an overlapped edit's own lines too would count them twice.
 */
export const runChange = (
  group: readonly TranscriptEntryDto[],
  calls: readonly ToolEntryDto[],
): CallChangeDto | undefined => {
  // Each count the run sums, with the paths it is counted by where it names them.
  const counts = calls.flatMap((call) => {
    const outcome = outcomeOf(group, call.call)
    const own = outcome?.overlapped === true ? undefined : outcome?.change
    return [
      ...(own === undefined ? [] : [{ change: own, named: namedPaths(call) }]),
      ...(outcome?.shared === undefined ? [] : [{ change: outcome.shared, named: undefined }]),
    ]
  })
  if (counts.length === 0) return undefined
  const paths = new Set(counts.flatMap(({ named }) => named ?? []))
  const unnamed = counts.filter(({ named }) => named === undefined)
  return {
    added: counts.reduce((sum, { change }) => sum + change.added, 0),
    removed: counts.reduce((sum, { change }) => sum + change.removed, 0),
    files: paths.size + unnamed.reduce((sum, { change }) => sum + change.files, 0),
  }
}
