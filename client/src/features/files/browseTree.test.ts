import { describe, expect, it } from "vitest"
import { browseRows, foldersOf, openFor } from "./browseTree"

const sized = (paths: readonly string[]) => paths.map((path) => ({ path, bytes: path.length }))

const PATHS = sized([
  "README.md",
  "src/app/server.ts",
  "src/app/dto.ts",
  "src/vcs/git.ts",
  "package.json",
])

describe("browseRows", () => {
  it("shows the top level only while every folder is shut, folders first", () => {
    expect(browseRows(PATHS, new Set()).map((r) => r.label)).toStrictEqual([
      "src",
      "README.md",
      "package.json",
    ])
  })

  it("walks into an open folder, and stops at a shut one inside it", () => {
    expect(
      browseRows(PATHS, new Set(["src", "src/app"])).map((r) => [r.label, r.depth]),
    ).toStrictEqual([
      ["src", 0],
      ["app", 1],
      ["server.ts", 2],
      ["dto.ts", 2],
      ["vcs", 1],
      ["README.md", 0],
      ["package.json", 0],
    ])
  })

  it("names a folded chain of lone folders by its whole path, and counts its last folder", () => {
    expect(browseRows(sized(["a/b/c.ts", "a/b/d/e.ts", "f.ts"]), new Set(["a/b"]))).toStrictEqual([
      {
        kind: "dir",
        path: "a/b",
        label: "a/b",
        depth: 0,
        open: true,
        counts: { folders: 1, files: 1, beneath: 2 },
        share: 2 / 3,
      },
      {
        kind: "dir",
        path: "a/b/d",
        label: "d",
        depth: 1,
        open: false,
        counts: { folders: 0, files: 1, beneath: 1 },
        share: 1 / 3,
      },
      { kind: "file", path: "a/b/c.ts", label: "c.ts", depth: 1, bytes: 8 },
      { kind: "file", path: "f.ts", label: "f.ts", depth: 0, bytes: 4 },
    ])
  })

  it("keeps an open folder's counts, and measures every share against the whole tree", () => {
    const [src] = browseRows(PATHS, new Set(["src"]))
    expect(src).toMatchObject({ open: true, counts: { folders: 2, files: 0, beneath: 3 } })
    expect(src?.kind === "dir" ? src.share : undefined).toBe(3 / 5)
  })
})

describe("foldersOf", () => {
  it("lists every folder above a file, outermost first", () => {
    expect(foldersOf("src/app/server.ts")).toStrictEqual(["src", "src/app"])
    expect(foldersOf("README.md")).toStrictEqual([])
  })
})

describe("openFor", () => {
  it("leaves the open set alone with no filter", () => {
    const open = new Set(["src"])
    expect(openFor(PATHS, " ", open)).toBe(open)
  })

  it("opens every folder holding a match while a filter is typed, beside those already open", () => {
    expect([...openFor(sized(["src/app/dto.ts"]), "dto", new Set(["docs"]))]).toStrictEqual([
      "docs",
      "src",
      "src/app",
    ])
  })
})
