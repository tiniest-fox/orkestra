import { describe, expect, it } from "vitest"
import { fileTree } from "../../format/fileTree"
import {
  countsOf,
  countWords,
  matching,
  shownTotals,
  sizedPaths,
  totalWords,
  totals,
} from "./treeCounts"

const FILES = {
  paths: ["README.md", "src/app/server.ts", "src/app/dto.ts", "src/vcs/git.ts", "src/main.ts"],
  bytes: [10, 20, 30, 40, 50],
}

describe("sizedPaths", () => {
  it("pairs each path with the size at its place", () => {
    expect(sizedPaths({ paths: ["a", "b"], bytes: [1, 2] })).toStrictEqual([
      { path: "a", bytes: 1 },
      { path: "b", bytes: 2 },
    ])
  })
})

describe("countsOf", () => {
  it("counts direct folders and files apart, and every file beneath", () => {
    const [src] = fileTree(sizedPaths(FILES))
    expect(src?.kind === "dir" ? countsOf(src.children) : undefined).toStrictEqual({
      folders: 2,
      files: 1,
      beneath: 4,
    })
  })

  it("counts a folded chain's last folder", () => {
    const [chain] = fileTree(
      sizedPaths({ paths: [".agents/skills/a/x.md", ".agents/skills/b.md"], bytes: [1, 1] }),
    )
    expect(chain?.label).toBe(".agents/skills")
    expect(chain?.kind === "dir" ? countsOf(chain.children) : undefined).toStrictEqual({
      folders: 1,
      files: 1,
      beneath: 2,
    })
  })
})

describe("totals", () => {
  it("counts every folder that holds a file, however deep, once", () => {
    expect(totals(FILES.paths)).toStrictEqual({ folders: 3, files: 5 })
    expect(totals([])).toStrictEqual({ folders: 0, files: 0 })
  })
})

describe("matching", () => {
  it("keeps the paths holding the text, ignoring case", () => {
    expect(matching(sizedPaths(FILES), "APP/").map((f) => f.path)).toStrictEqual([
      "src/app/server.ts",
      "src/app/dto.ts",
    ])
  })

  it("keeps every path for a blank filter", () => {
    expect(matching(sizedPaths(FILES), "  ")).toHaveLength(5)
  })
})

describe("shownTotals", () => {
  it("counts only what the filter keeps, and the whole list when it is cleared", () => {
    expect(shownTotals(FILES, "dto")).toStrictEqual({ folders: 2, files: 1 })
    expect(shownTotals(FILES, "")).toStrictEqual({ folders: 3, files: 5 })
    expect(shownTotals(undefined, "dto")).toBeUndefined()
  })
})

describe("words", () => {
  it("leaves out a zero half of a folder's count, and writes one in the singular", () => {
    expect(countWords({ folders: 2, files: 3 })).toBe("2 folders · 3 files")
    expect(countWords({ folders: 18, files: 0 })).toBe("18 folders")
    expect(countWords({ folders: 0, files: 1 })).toBe("1 file")
  })

  it("writes the project total with both halves and grouped thousands", () => {
    expect(totalWords({ folders: 181, files: 1873 })).toBe("181 folders · 1,873 files")
    expect(totalWords({ folders: 0, files: 1 })).toBe("0 folders · 1 file")
  })
})
