import { describe, expect, it } from "vitest"
import { makeHostGit, makeListing, makeTrak } from "../fixtures"
import { queryKeys } from "../queryCache"
import type { ProjectStart } from "../slots"
import { afterAnswer, afterStart, type EarlyPage, openedBy } from "./useEarlyPage"

const START: ProjectStart = {
  stand: "starting",
  name: "harbor",
  lists: {
    list: { traks: [makeTrak({ id: "one" })], archived: 0 },
    git: makeHostGit(),
    forge: makeListing(),
    pulls: [{ branch: "trak/one", at: 1 }],
    files: [
      ["one", 2],
      ["two", 3],
    ],
  },
}

const opened = (): EarlyPage => {
  const page = openedBy(START)
  if (page === undefined) throw new Error("the page did not open early")
  return page
}

describe("the parts an answer replaces", () => {
  it("drops the part answered for, and only that one", () => {
    const page = afterAnswer(opened(), queryKeys.traks)
    expect(page.handed).toEqual({ ...START.lists, list: undefined })
    expect([...page.answered]).toEqual(["list"])
    expect(afterAnswer(page, queryKeys.traks)).toBe(page)
  })

  it("counts an answer for a part that was never handed over", () => {
    expect([...afterAnswer(opened(), queryKeys.goals).answered]).toEqual(["goals"])
  })

  it("drops the remembered pull requests with the forge listing, whatever it asked about", () => {
    const { handed } = afterAnswer(opened(), queryKeys.pullRequests(["trak/one"]))
    expect(handed.forge).toBeUndefined()
    expect(handed.pulls).toBeUndefined()
  })

  it("drops one trak's file count at a time, and none for one file's diff", () => {
    const page = opened()
    expect(afterAnswer(page, queryKeys.uncommittedAt("one", "s")).handed.files).toEqual([
      ["two", 3],
    ])
    expect(afterAnswer(page, queryKeys.changedFile("one", "uncommitted", "a.ts"))).toBe(page)
  })

  it("is moved by no other answer", () => {
    const page = opened()
    expect(afterAnswer(page, queryKeys.trak("one"))).toBe(page)
    expect(afterAnswer(page, queryKeys.processes("one"))).toBe(page)
  })
})

describe("where the start stands", () => {
  it("opens no early page without lists", () => {
    expect(openedBy(undefined)).toBeUndefined()
    expect(openedBy({ ...START, lists: undefined })).toBeUndefined()
  })

  it("follows the host until ready, which is final", () => {
    const failed = afterStart(opened(), {
      ...START,
      stand: "failed",
      failure: { reason: "exit 1" },
    })
    expect(failed).toMatchObject({ stand: "failed", failure: { reason: "exit 1" } })
    const ready = afterStart(failed, { ...START, stand: "ready" })
    expect(ready.stand).toBe("ready")
    expect(afterStart(ready, START)).toBe(ready)
  })

  it("is the same page for a new object that says the same", () => {
    const failed = { ...START, stand: "failed" as const, failure: { reason: "exit 1" } }
    const page = afterStart(opened(), failed)
    expect(afterStart(page, { ...failed, failure: { reason: "exit 1" } })).toBe(page)
  })

  it("keeps the lists it opened with", () => {
    const page = opened()
    const other = { ...START, name: "pier", lists: { list: { traks: [], archived: 0 } } }
    expect(afterStart(page, other).handed).toBe(page.handed)
  })
})
