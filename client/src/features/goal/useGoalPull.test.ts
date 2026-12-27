/**
 * Tier 1 (`testing-tiers`): the options factories, with no React and no network. The guards
 * live in the hook and are asserted where the press is drawn: `GoalPage.pull.test.tsx`.
 */

import { describe, expect, it } from "vitest"
import { goalPullQueryOptions, mergeGoalPullMutationOptions } from "./useGoalPull"

describe("mergeGoalPullMutationOptions", () => {
  /** The pull request too: GitHub's next answer is what the tab draws until the goal ends. */
  it("invalidates the goal, the goals and the goal's pull request", async () => {
    const keys: unknown[][] = []
    const cache = {
      invalidateQueries: ({ queryKey }: { readonly queryKey: readonly unknown[] }) => {
        keys.push([...queryKey])
        return Promise.resolve()
      },
    }
    await mergeGoalPullMutationOptions("g1", cache, () => Promise.resolve()).onSuccess()
    expect(keys).toEqual([["goal", "g1"], ["goals"], ["pull-request", "goal", "g1"]])
  })
})

describe("goalPullQueryOptions", () => {
  it("keys apart from a trak's answer, and asks only where it is told to", () => {
    const asked = goalPullQueryOptions("g1", false)
    expect(asked.queryKey).toEqual(["pull-request", "goal", "g1"])
    expect(asked.enabled).toBe(false)
  })
})
