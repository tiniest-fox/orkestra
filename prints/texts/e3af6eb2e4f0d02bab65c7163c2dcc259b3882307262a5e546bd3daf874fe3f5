/**
 * What the trak list draws of the parts that depend on which traks it holds: the engine's
 * answers, and under them what a host handed over that no answer has replaced yet.
 *
 * The forge and the file counts are matched by branch and by trak, so what was handed over
 * still says something about the live list's rows until its own answer arrives.
 */

import type { ForgeListingDto, TrakListDto } from "../../api/types"
import type { ForgeMemory, Remembered } from "../../forgeMemory"
import type { HandedLists } from "../../slots"
import { forgeBranches } from "./pullRung"
import { stepFilesAsks } from "./stepFiles"
import { askedBranches } from "./useForgeListing"

interface Drawn {
  readonly list: TrakListDto | undefined
  readonly forge: ForgeListingDto | undefined
  readonly memory: ForgeMemory
  readonly files: ReadonlyMap<string, number>
}

/** Both memories, the newer word on each branch. */
const newest = (live: ForgeMemory, pulls: HandedLists["pulls"]): ForgeMemory => {
  if (pulls === undefined) return live
  const both = new Map<string, Remembered>(live)
  for (const { branch, pull, at } of pulls)
    if (at > (live.get(branch)?.at ?? 0)) both.set(branch, { pull, at })
  return both
}

/** `live` where the engine has answered, and `handed` where it has not. */
export const drawnFrom = (
  live: Drawn,
  handed: Partial<HandedLists> | undefined,
): Drawn & { readonly asked: readonly string[] } => {
  const list = live.list ?? handed?.list
  const traks = list?.traks ?? []
  // A live row draws a count only while its trak is one the page asks about.
  const counted = new Set(stepFilesAsks(traks).map(({ id }) => id))
  const kept = handed?.files?.filter(([id]) => live.list === undefined || counted.has(id)) ?? []
  return {
    list,
    forge: live.forge ?? handed?.forge,
    memory: newest(live.memory, handed?.pulls),
    files: kept.length === 0 ? live.files : new Map([...kept, ...live.files]),
    asked: askedBranches(forgeBranches(traks)),
  }
}
