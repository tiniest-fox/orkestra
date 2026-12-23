/**
 * Tier 1 (`testing-tiers`): the options factory, with no React and no network. A share on
 * a root changes the access answer of everything under it, so it sweeps every one.
 */

import { describe, expect, it } from "vitest"
import { shareMutationOptions } from "./useShare"

const spyCache = () => {
  const keys: unknown[][] = []
  return {
    keys,
    invalidateQueries: ({ queryKey }: { readonly queryKey: readonly unknown[] }) => {
      keys.push([...queryKey])
      return Promise.resolve()
    },
  }
}

describe("shareMutationOptions", () => {
  it("sweeps every access answer, the trak and the list on a trak's share", async () => {
    const cache = spyCache()
    await shareMutationOptions({ trak: "t-1" }, cache, () => Promise.resolve()).onSuccess()
    expect(cache.keys).toEqual([["access"], ["trak", "t-1"], ["traks"]])
  })

  it("sweeps every access answer, the goal and the goals on a goal's share", async () => {
    const cache = spyCache()
    await shareMutationOptions({ goal: "g-1" }, cache, () => Promise.resolve()).onSuccess()
    expect(cache.keys).toEqual([["access"], ["goal", "g-1"], ["goals"]])
  })
})
