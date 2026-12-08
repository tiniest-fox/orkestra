import { describe, expect, it } from "vitest"
import type { ToolEntryDto, TranscriptEntryDto } from "../api/types"
import { makeNote, makeTool } from "../fixtures"
import { changeOn, runChange } from "./callChange"

const edit = (call: string, path: string): ToolEntryDto =>
  makeTool({ name: "Edit", kind: "Edit", detail: path, call })

const answered = (call: string, added: number, removed: number, files = 1): TranscriptEntryDto =>
  makeNote({ text: "ToolResult(ok)", call, change: { added, removed, files } })

const shell = (call: string): ToolEntryDto => makeTool({ name: "Bash", kind: "Bash", call })

describe("changeOn", () => {
  it("reads the change off the outcome answering the call, and nothing for a call with none", () => {
    const group = [edit("c1", "a.ts"), answered("c1", 2, 1), makeTool({ call: "c2" })]
    expect(changeOn(group, "c1")).toEqual({ added: 2, removed: 1, files: 1 })
    expect(changeOn(group, "c2")).toBeUndefined()
    expect(changeOn(group, undefined)).toBeUndefined()
  })
})

describe("runChange", () => {
  it("sums the lines of every call and counts a file edited twice once", () => {
    const calls = [edit("c1", "a.ts"), edit("c2", "a.ts"), edit("c3", "b.ts")]
    const group = [...calls, answered("c1", 1, 1), answered("c2", 2, 3), answered("c3", 4, 0)]
    expect(runChange(group, calls)).toEqual({ added: 7, removed: 4, files: 2 })
  })

  it("counts a change over several files by its paths", () => {
    const several = makeTool({
      name: "fileChange",
      kind: "Edit",
      detail: "a.ts",
      paths: ["a.ts", "c.ts"],
      call: "c2",
    })
    const calls = [edit("c1", "a.ts"), several]
    const group = [...calls, answered("c1", 1, 0), answered("c2", 3, 1, 2)]
    expect(runChange(group, calls)).toEqual({ added: 4, removed: 1, files: 2 })
  })

  it("sums an overlapping set's count once, in place of its calls' own", () => {
    const calls = [shell("c1"), edit("c2", "a.ts"), shell("c3")]
    const group = [
      ...calls,
      makeNote({ text: "ToolResult(ok)", call: "c1", overlapped: true }),
      makeNote({
        text: "ToolResult(ok)",
        call: "c2",
        overlapped: true,
        change: { added: 1, removed: 1, files: 1 },
        shared: { added: 5, removed: 2, files: 3 },
      }),
      answered("c3", 1, 0),
    ]
    expect(runChange(group, calls)).toEqual({ added: 6, removed: 2, files: 4 })
    expect(changeOn(group, "c2")).toEqual({ added: 1, removed: 1, files: 1 })
    expect(changeOn(group, "c1")).toBeUndefined()
  })

  it("says nothing for a run whose calls carry no change", () => {
    const calls = [makeTool({ call: "c1" }), makeTool({ name: "Bash", kind: "Bash", call: "c2" })]
    const group = [...calls, makeNote({ text: "ToolResult(ok)", call: "c1" })]
    expect(runChange(group, calls)).toBeUndefined()
  })
})
