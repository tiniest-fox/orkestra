/**
 * Tier 1 (`testing-tiers`): the options factory and the two readers, with no React and no
 * network. `useApprove.test.ts`'s reasoning for the two keys: a note changes the detail on
 * this screen and the row in the list behind it.
 */

import { describe, expect, it } from "vitest"
import { makeAgentStep, makeDetail, makePlan } from "../../fixtures"
import { gateNote, noteMutationOptions, notesOf } from "./useNote"

const ID = "trak-1"

describe("noteMutationOptions", () => {
  it("hands the entry and the note to the route, and takes one back with none", async () => {
    const sent: unknown[] = []
    const options = noteMutationOptions(ID, { invalidateQueries: () => Promise.resolve() }, (a) => {
      sent.push(a)
      return Promise.resolve()
    })
    await options.mutationFn({ at: 2, note: "check the footer" })
    await options.mutationFn({ at: 2, note: undefined })
    expect(sent).toEqual([
      { at: 2, note: "check the footer" },
      { at: 2, note: undefined },
    ])
  })

  it("invalidates the detail and the list", async () => {
    const keys: unknown[][] = []
    await noteMutationOptions(
      ID,
      {
        invalidateQueries: ({ queryKey }) => {
          keys.push([...queryKey])
          return Promise.resolve()
        },
      },
      () => Promise.resolve(),
    ).onSuccess()
    expect(keys).toHaveLength(2)
  })
})

describe("gateNote", () => {
  const plan = makePlan({
    steps: [
      { type: "compose" },
      makeAgentStep({ agent: "work" }),
      makeAgentStep({ agent: "review" }),
    ],
  })
  const notes = [{ step: 2, note: "look at the footer" }]

  it("names the note on the step whose gate waits, by the entry's key", () => {
    const trak = makeDetail({
      plan,
      notes,
      state: { _tag: "AwaitingHuman", gate: 3, filed: true, step: 2, kind: "approval" },
    })
    expect(gateNote(trak)).toEqual({ at: "2-review", text: "look at the footer" })
    expect(notesOf(trak).get(2)).toBe("look at the footer")
  })

  it("names none where the gate is another step's, no gate waits, or nothing has loaded", () => {
    const at = (step: number) =>
      makeDetail({
        plan,
        notes,
        state: { _tag: "AwaitingHuman", gate: 3, filed: true, step, kind: "approval" },
      })
    expect(gateNote(at(1))).toBeUndefined()
    expect(
      gateNote(makeDetail({ plan, notes, state: { _tag: "AgentWorking", step: 2 } })),
    ).toBeUndefined()
    expect(gateNote(undefined)).toBeUndefined()
  })
})
