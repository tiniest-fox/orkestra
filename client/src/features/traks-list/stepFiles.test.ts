/**
 * Tier 1: which rows ask for the step's file count, and what makes a row ask again.
 */

import { describe, expect, it } from "vitest"
import { makeTrak } from "../../fixtures"
import { stepFilesAsks } from "./stepFiles"

const held = {
  inputTokens: 20,
  outputTokens: 1_000,
  cacheReadTokens: 119_000,
  cacheWriteTokens: 4_980,
}
const working = makeTrak({
  id: "w",
  state: { _tag: "AgentWorking", step: 2 },
  running: true,
  moved: 1_000,
  context: { held, window: 200_000 },
})

describe("stepFilesAsks", () => {
  it("asks only for the rows that draw a ring", () => {
    const merged = makeTrak({
      id: "m",
      state: { _tag: "Merged", sha: "abc1234" },
    })
    const windowless = makeTrak({ id: "n", context: { held } })
    expect(stepFilesAsks([working, merged, windowless]).map((ask) => ask.id)).toEqual(["w"])
  })

  it("stamps a row the same on a poll where nothing about it moved", () => {
    const again = { ...working }
    expect(stepFilesAsks([again])).toEqual(stepFilesAsks([working]))
  })

  it("stamps it later when its trak moves, and later again when nothing holds it", () => {
    const [before] = stepFilesAsks([working])
    const [moved] = stepFilesAsks([{ ...working, moved: 2_000 }])
    const [resting] = stepFilesAsks([{ ...working, moved: 2_000, running: false }])
    expect(moved?.stamp).toBeGreaterThan(before?.stamp ?? 0)
    expect(resting?.stamp).toBeGreaterThan(moved?.stamp ?? 0)
  })
})
