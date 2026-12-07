/**
 * Tier 1 (`testing-tiers`): the options factory, with no React and no network —
 * `useRecomposeFailed.test.ts`'s two silent failures, on the press that moves a failed step
 * onto another model. The press guards live in the hook rather than the factory.
 */

import { describe, expect, it, vi } from "vitest"
import { switchModelMutationOptions } from "./useSwitchModel"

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

describe("switchModelMutationOptions", () => {
  it("invalidates the detail and the list, because a switched trak is running again", async () => {
    const cache = spyCache()
    await switchModelMutationOptions(ID, cache, () => Promise.resolve()).onSuccess()
    expect(cache.keys).toEqual([["trak", ID], ["traks"]])
  })

  /** A failed trak is still failed on the next poll, so a send on construction would spend per render. */
  it("sends nothing until the mutation runs", () => {
    const send = vi.fn<(model: string) => Promise<void>>(() => Promise.resolve())
    switchModelMutationOptions(ID, spyCache(), send)
    expect(send).not.toHaveBeenCalled()
  })
})
