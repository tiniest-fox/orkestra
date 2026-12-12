// Tier 1: which births open the thread with the person's words.

import { describe, expect, it } from "vitest"
import { makeProposal, makeTrakCreated } from "../../../fixtures"
import { openingWords } from "./opening"

describe("the words a trak opened with", () => {
  it("are the request of a trak started with an agent", () => {
    const log = [makeTrakCreated({ description: "Draw the door", plan: makeProposal() })]
    expect(openingWords(log)).toEqual({ text: "Draw the door", attachments: [] })
  })

  it("are the request of a trak the orchestrator plans, which no chat carries", () => {
    expect(openingWords([makeTrakCreated({ description: "Draw the door" })])).toEqual({
      text: "Draw the door",
      attachments: [],
    })
  })

  it("are none on a child, whose plan a composer wrote", () => {
    const log = [
      makeTrakCreated({
        description: "wire the band",
        plan: makeProposal(),
        parent: { id: "p", step: 2, child: 0, depth: 1 },
      }),
    ]
    expect(openingWords(log)).toBeUndefined()
  })
})
