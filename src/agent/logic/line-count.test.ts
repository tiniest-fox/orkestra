import { describe, expect, it } from "vitest"
import { numstatChange } from "./line-count.js"

describe("numstatChange", () => {
  it("sums each file's lines and counts the files, a binary file adding no lines", () => {
    expect(numstatChange(["1\t1\ta.txt", "3\t0\tc.txt", "-\t-\timage.png", ""])).toEqual({
      added: 4,
      removed: 1,
      files: 3,
    })
  })

  it("is nothing where no file changed", () => {
    expect(numstatChange([])).toBeUndefined()
    expect(numstatChange([""])).toBeUndefined()
  })
})
