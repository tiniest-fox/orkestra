import { describe, expect, it } from "vitest"
import { makeChanges, makeFileChange } from "../fixtures"
import { changedFiles } from "./changedFiles"

describe("changedFiles", () => {
  it("counts the files the slice sent and the ones the cap dropped", () => {
    const changes = makeChanges({
      files: [makeFileChange({ path: "a.ts" }), makeFileChange({ path: "b.ts" })],
      omittedFiles: 3,
    })
    expect(changedFiles(changes)).toBe(5)
  })

  it("is undefined for a clean checkout and for no answer yet", () => {
    expect(changedFiles(makeChanges({ files: [] }))).toBeUndefined()
    expect(changedFiles(undefined)).toBeUndefined()
  })
})
