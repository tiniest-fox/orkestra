import { describe, expect, it } from "vitest"
import type { TrakAccessDto } from "../api/types"
import { driversOf, faceOf, matching, mayChat, mayDrive, named, sharingDrawn } from "./sharing"

const maya = { user: "gh:1", login: "maya", name: "Maya Okafor" }
const jun = { user: "gh:2", login: "jun", name: "Jun Park" }
const sam = { user: "gh:3", login: "sam", name: "Sam Reyes" }

const access = (over: Partial<TrakAccessDto>): TrakAccessDto => ({
  level: "owner",
  people: [],
  members: [],
  ...over,
})

describe("sharingDrawn", () => {
  it("draws nothing on an engine that serves one person", () => {
    expect(sharingDrawn(access({}))).toBe(false)
    expect(sharingDrawn(undefined)).toBe(false)
  })

  it("draws for an owner alone with members to let in, and for a shared item", () => {
    expect(sharingDrawn(access({ people: [{ ...maya, level: "owner" }], members: [jun] }))).toBe(
      true,
    )
    expect(
      sharingDrawn(
        access({
          level: "watch",
          people: [
            { ...maya, level: "owner" },
            { ...jun, level: "watch" },
          ],
        }),
      ),
    ).toBe(true)
  })
})

describe("levels", () => {
  it("lets ask chat and not drive, and watch do neither", () => {
    expect([mayChat("watch"), mayDrive("watch")]).toEqual([false, false])
    expect([mayChat("ask"), mayDrive("ask")]).toEqual([true, false])
    expect([mayChat("drive"), mayDrive("drive")]).toEqual([true, true])
    expect([mayChat("owner"), mayDrive("owner")]).toEqual([true, true])
  })
})

describe("driversOf and named", () => {
  it("names the owner and every drive holder", () => {
    const people = [
      { ...maya, level: "owner" as const },
      { ...jun, level: "drive" as const },
      { ...sam, level: "ask" as const },
    ]
    expect(named(driversOf(access({ people })))).toBe("@maya or @jun")
    expect(named([maya, jun, sam])).toBe("@maya, @jun or @sam")
    expect(named([maya])).toBe("@maya")
  })
})

describe("matching", () => {
  it("keeps a member by login or by name, case aside", () => {
    expect(matching([maya, jun], "PARK")).toEqual([jun])
    expect(matching([maya, jun], "may")).toEqual([maya])
    expect(matching([maya, jun], " ")).toEqual([maya, jun])
  })
})

describe("faceOf", () => {
  const speakers = { owner: maya.user, people: [maya, jun] }

  it("wears no face on a root never shared, or on a composer's message", () => {
    expect(faceOf(undefined, jun.user, { by: jun.user })).toBeUndefined()
    expect(faceOf(speakers, jun.user, { composer: true })).toBeUndefined()
  })

  it("reads a message naming nobody as the owner's, and the viewer's own as theirs", () => {
    expect(faceOf(speakers, jun.user, {})).toEqual({ login: "maya", you: false })
    expect(faceOf(speakers, jun.user, { by: jun.user })).toEqual({ login: "jun", you: true })
  })

  it("falls back to the user id where the host named no login", () => {
    expect(faceOf(speakers, undefined, { by: "gh:9" })).toEqual({ login: "gh:9", you: false })
  })
})
