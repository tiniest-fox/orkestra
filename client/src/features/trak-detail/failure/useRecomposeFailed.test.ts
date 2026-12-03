/**
 * Tier 1 (`testing-tiers`): the options factory, with no React and no network —
 * `useResume.test.ts`'s two silent failures, on the press that sends a failed turn back to
 * the composer. The press guards live in the hook rather than the factory.
 */

import { describe, expect, it, vi } from "vitest"
import { recomposeFailedMutationOptions } from "./useRecomposeFailed"

const ID = "trak-1"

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

describe("recomposeFailedMutationOptions", () => {
  it("invalidates the detail and the list, because a recomposed trak is composing", async () => {
    const cache = spyCache()
    await recomposeFailedMutationOptions(ID, cache, () => Promise.resolve()).onSuccess()
    expect(cache.keys).toEqual([["trak", ID], ["traks"]])
  })

  /** A failed trak is still failed on the next poll, so a send on construction would spend per render. */
  it("sends nothing until the mutation runs", () => {
    const send = vi.fn<(note: string) => Promise<void>>(() => Promise.resolve())
    recomposeFailedMutationOptions(ID, spyCache(), send)
    expect(send).not.toHaveBeenCalled()
  })
})
