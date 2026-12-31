import { describe, expect, it } from "vitest"
import { makeListing, makeTrak } from "../../fixtures"
import { drawnFrom } from "./handed"

const NOTHING = { list: undefined, forge: undefined, memory: new Map(), files: new Map() }
const list = (id: string) => ({ traks: [makeTrak({ id })], archived: 0 })

describe("what the list draws", () => {
  it("is the handed parts until there is an answer, and the answer from then on", () => {
    const handed = { list: list("old"), files: [["old", 2]] as const }
    expect(drawnFrom(NOTHING, handed)).toMatchObject({
      list: handed.list,
      files: new Map([["old", 2]]),
    })
    expect(drawnFrom({ ...NOTHING, list: list("new") }, handed).list).toEqual(list("new"))
  })

  it("draws no handed count on a live row that the page asks no count for", () => {
    const drawn = drawnFrom({ ...NOTHING, list: list("one") }, { files: [["one", 2]] })
    expect(drawn.files.size).toBe(0)
  })

  it("takes the newer word on each branch", () => {
    const memory = new Map([
      ["a", { pull: undefined, at: 5 }],
      ["b", { pull: undefined, at: 1 }],
    ])
    const pulls = [
      { branch: "a", at: 3 },
      { branch: "b", at: 4 },
      { branch: "c", at: 2 },
    ]
    const drawn = drawnFrom({ ...NOTHING, memory }, { pulls })
    expect([...drawn.memory].map(([branch, { at }]) => [branch, at])).toEqual([
      ["a", 5],
      ["b", 4],
      ["c", 2],
    ])
  })

  it("reads a handed listing's entries as the oldest word", () => {
    const forge = makeListing({ entries: [{ branch: "a" }, { branch: "b" }] })
    const drawn = drawnFrom(NOTHING, { forge, pulls: [{ branch: "a", at: 3 }] })
    expect([...drawn.memory].map(([branch, { at }]) => [branch, at])).toEqual([
      ["a", 3],
      ["b", 0],
    ])
  })

  it("reads the handed listing before one the query holds, which is a restored one", () => {
    const forge = { _tag: "NoOrigin" } as const
    expect(drawnFrom({ ...NOTHING, forge: makeListing() }, { forge }).forge).toBe(forge)
  })

  it("is the answers alone on an ordinary page", () => {
    expect(drawnFrom(NOTHING, undefined)).toMatchObject(NOTHING)
  })
})
