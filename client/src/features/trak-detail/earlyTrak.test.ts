import { describe, expect, it } from "vitest"
import {
  makeAgent,
  makeListing,
  makeParent,
  makePullRequestSummary,
  makeTrak,
} from "../../fixtures"
import type { HandedLists } from "../../slots"
import { earlyTrak } from "./earlyTrak"

const parent = makeTrak({
  id: "whole",
  title: "The whole",
  state: { _tag: "AwaitingChildren", step: 2 },
})
const piece = makeTrak({
  id: "piece",
  title: "A piece",
  parent: makeParent({ id: "whole" }),
  state: { _tag: "AgentWorking", step: 0 },
  running: true,
  agent: "maker",
  instruction: "Make the piece",
})
const lists = (over: Partial<HandedLists> = {}): Partial<HandedLists> => ({
  list: { traks: [parent, piece], archived: 0 },
  agents: [makeAgent({ name: "maker", icon: "hammer" })],
  ...over,
})

describe("what the handed lists tell of an opened trak", () => {
  it.each([
    ["the piece's own address", "piece", undefined],
    ["its parent's, naming the piece", "whole", "piece"],
    ["its parent's, at one of the piece's positions", "whole", "piece:0"],
  ])("draws a piece under its parent's header, from %s", (_, id, spot) => {
    expect(earlyTrak(lists(), id, spot)).toMatchObject({
      name: "The whole",
      id: "whole",
      agent: "maker",
      instruction: "Make the piece",
    })
  })

  it("draws the parent's own position where the address names no piece", () => {
    const found = earlyTrak(lists(), "whole", "2")
    expect(found?.agent).toBeUndefined()
    expect(found?.standing.label).toBeUndefined()
  })

  it("answers nothing for an address the list does not hold, or with no list left", () => {
    expect(earlyTrak(lists(), "elsewhere", undefined)).toBeUndefined()
    expect(earlyTrak({}, "whole", undefined)).toBeUndefined()
  })

  it("says what the row says of the pull request, and offers no merge once it went in", () => {
    const done = makeTrak({
      id: "done",
      state: { _tag: "Finished" },
      branch: "trak/done",
      branchMoved: true,
    })
    const forge = makeListing({
      entries: [{ branch: "trak/done", pull: makePullRequestSummary({ state: "merged" }) }],
    })
    const found = earlyTrak({ list: { traks: [done], archived: 0 }, forge }, "done", undefined)
    expect(found?.standing.label).not.toBe("Ready to merge")
    expect(found?.card).toMatchObject({ kind: "finished", merge: false })
  })

  it("names the owner only where the viewer is somebody else", () => {
    const people = [{ user: "u1", login: "maya", name: "Maya" }]
    const owned = (level: "owner" | "ask") =>
      earlyTrak(
        { list: { traks: [{ ...parent, owner: "u1", level }], archived: 0, people } },
        "whole",
        undefined,
      )
    expect(owned("ask")?.owner).toBe("maya")
    expect(owned("ask")?.drives).toBe(false)
    expect(owned("owner")?.owner).toBeUndefined()
  })
})
