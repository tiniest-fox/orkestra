import { describe, expect, it } from "vitest"
import { sharedLogins } from "./faces"

const people = [
  { user: "gh:1", login: "maya", name: "Maya Okafor" },
  { user: "gh:2", login: "jun", name: "Jun Park" },
]

describe("sharedLogins", () => {
  it("resolves each user id to its login, falling back to the id", () => {
    expect(sharedLogins(["gh:2", "gh:9"], people)).toEqual(["jun", "gh:9"])
  })

  it("draws nothing for a root never shared, or a surface with no people", () => {
    expect(sharedLogins(undefined, people)).toEqual([])
    expect(sharedLogins(["gh:2"], undefined)).toEqual([])
  })
})
