/**
 * What the trak list draws of the parts that depend on which traks it holds: the engine's
 * answers, and under them what a host handed over that no answer has replaced yet.
 *
 * The forge and the file counts are matched by branch and by trak, so what was handed over
 * still says something about the live list's rows until its own answer arrives.
 *
 * **The handed listing comes before the query's own**, the other way round from every other
 * part. It is dropped once the engine answers, so until then the query can hold only a listing
 * restored from this browser's storage. `rungsOf` reads a listing's tag alone, which carries no
 * time to compare; the branches of both are merged by time in `newest`.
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

/**
 * The newest word on each branch: the page's own memory, over what was remembered, over the
 * handed listing, whose entries carry no time and so are the oldest.
 */
const newest = (live: ForgeMemory, handed: Partial<HandedLists> | undefined): ForgeMemory => {
  const { forge, pulls } = handed ?? {}
  if (forge === undefined && pulls === undefined) return live
  const said = new Map<string, Remembered>()
  if (forge?._tag === "PullRequests")
    for (const { branch, pull } of forge.entries) said.set(branch, { pull, at: 0 })
  for (const { branch, pull, at } of pulls ?? []) said.set(branch, { pull, at })
  for (const [branch, own] of live) if (own.at >= (said.get(branch)?.at ?? 0)) said.set(branch, own)
  return said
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
    forge: handed?.forge ?? live.forge,
    memory: newest(live.memory, handed),
    files: kept.length === 0 ? live.files : new Map([...kept, ...live.files]),
    asked: askedBranches(forgeBranches(traks)),
  }
}
