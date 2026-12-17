import { describe, expect, it } from "vitest"
import { makeTrak } from "../../fixtures"
import { ownerLogin, sharedLogins } from "./faces"

const people = [
  { user: "gh:1", login: "maya", name: "Maya Okafor" },
  { user: "gh:2", login: "jun", name: "Jun Park" },
  { user: "gh:3", login: "ana", name: "Ana Silva" },
]

describe("sharedLogins", () => {
  it("resolves each user id to its login, falling back to the id", () => {
    expect(sharedLogins(["gh:2", "gh:9"], people, undefined)).toEqual(["jun", "gh:9"])
  })

  it("draws nothing for a root never shared, or a surface with no people", () => {
    expect(sharedLogins(undefined, people, undefined)).toEqual([])
    expect(sharedLogins(["gh:2"], undefined, undefined)).toEqual([])
  })

  it("leaves the owner out, whose face is on the row's square", () => {
    const trak = makeTrak({ owner: "gh:1", level: "watch", sharedWith: ["gh:1", "gh:2", "gh:3"] })
    expect(sharedLogins(trak.sharedWith, people, trak.owner)).toEqual(["jun", "ana"])
  })
})

describe("ownerLogin", () => {
  it("names the owner of a trak the viewer does not own", () => {
    expect(ownerLogin(makeTrak({ owner: "gh:1", level: "watch" }), people)).toBe("maya")
    expect(ownerLogin(makeTrak({ owner: "gh:1", level: "drive" }), people)).toBe("maya")
  })

  it("names nobody on the viewer's own trak, or where the engine sends no level", () => {
    expect(ownerLogin(makeTrak({ owner: "gh:1", level: "owner" }), people)).toBeUndefined()
    expect(ownerLogin(makeTrak({ owner: "gh:1" }), people)).toBeUndefined()
    expect(ownerLogin(makeTrak({ owner: "gh:1", level: "ask" }), undefined)).toBeUndefined()
  })
})
