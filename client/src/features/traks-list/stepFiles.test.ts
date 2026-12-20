/**
 * Tier 1: which rows ask for the step's file count, and what makes a row ask again.
 */

import { describe, expect, it } from "vitest"
import { makeText, makeTrak } from "../../fixtures"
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

  it("stamps it anew when the running turn makes a call or its window grows", () => {
    const [before] = stepFilesAsks([working])
    const [called] = stepFilesAsks([{ ...working, activity: [makeText()] }])
    const [grown] = stepFilesAsks([
      {
        ...working,
        context: { held: { ...held, outputTokens: 1_200 }, window: 200_000 },
      },
    ])
    expect(called?.stamp).not.toBe(before?.stamp)
    expect(grown?.stamp).not.toBe(before?.stamp)
  })

  it("stamps it anew when the trak comes to rest", () => {
    const [before] = stepFilesAsks([working])
    const [resting] = stepFilesAsks([
      {
        ...working,
        state: { _tag: "AwaitingHuman", gate: 3, filed: true, step: 2, kind: "approval" },
        running: false,
      },
    ])
    expect(resting?.stamp).not.toBe(before?.stamp)
  })
})
