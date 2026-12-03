import { describe, expect, it } from "vitest"
import type { GoalDetailDto, TrakAccessDto } from "../../api/types"
import { makeGoal, makeGoalDetail } from "../../fixtures"
import { goalLevel, levelView } from "./levelView"

const detail: GoalDetailDto = makeGoalDetail({
  goal: makeGoal({ offers: ["Confirm", "Chat", "Retry"] }),
})

const maya = { user: "gh:1", login: "maya", name: "Maya Okafor" }
const jun = { user: "gh:2", login: "jun", name: "Jun Park" }
const sam = { user: "gh:3", login: "sam", name: "Sam Reyes" }

const shared = (level: TrakAccessDto["level"]): TrakAccessDto => ({
  level,
  user: sam.user,
  people: [
    { ...maya, level: "owner" },
    { ...jun, level: "drive" },
    { ...sam, level },
  ],
  members: [],
})

describe("a goal as the viewer's level leaves it", () => {
  it("offers an owner, a driver and an unanswered access every press the engine offers", () => {
    for (const level of ["owner", "drive", undefined] as const)
      expect(levelView(detail, level).goal.offers).toEqual(["Confirm", "Chat", "Retry"])
  })

  it("offers an ask holder the chat alone", () => {
    expect(levelView(detail, "ask").goal.offers).toEqual(["Chat"])
  })

  it("offers a watcher nothing", () => {
    expect(levelView(detail, "watch").goal.offers).toEqual([])
  })
})

describe("what the screen draws for a level", () => {
  it("withholds nothing from a driver, or while the access is unanswered", () => {
    expect(goalLevel(shared("drive"))).toEqual({
      drives: true,
      watching: undefined,
      drivers: undefined,
    })
    expect(goalLevel(undefined)).toEqual({ drives: true, watching: undefined, drivers: undefined })
  })

  it("names the drivers to an ask holder, and no band", () => {
    expect(goalLevel(shared("ask"))).toEqual({
      drives: false,
      watching: undefined,
      drivers: "@maya or @jun",
    })
  })

  it("gives a watcher the band, naming the owner", () => {
    expect(goalLevel(shared("watch")).watching).toEqual({ owner: "maya" })
  })
})
