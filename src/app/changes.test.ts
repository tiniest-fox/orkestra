// Tier-1: which two commits a slice of the work sits between.
//
// The interesting half of the changes route. Everything a person will notice
// being wrong — a step showing the step before it, a retried step showing only
// its retry — is decided here, off the log alone.

import { describe, expect, it } from "vitest"
import { BranchName, CommitSha, Worktree, WorktreePath } from "../vcs/index.js"
import { type Event, Events } from "../workflow/domain/event.js"
import { emptyTrak, type Trak, TrakId } from "../workflow/domain/trak.js"
import type { ChangesDto, FileChangeDto } from "@orkestra/shared/dto/changes"
import {
  ChangesForm,
  countsOf,
  pathsOf,
  rangeFor,
  requestedAt,
  requestedForm,
  summaryOf,
  treeCompare,
} from "./changes.js"

const BASE = CommitSha.make("base0000")
const sha = (s: string): CommitSha => CommitSha.make(s)

const worktree = Worktree.make({
  path: WorktreePath.make("/tmp/wk"),
  branch: BranchName.make("trak/t1"),
  base: BASE,
})

const trakWith = (log: readonly Event[]): { trak: Trak; log: readonly Event[] } => ({
  trak: { ...emptyTrak(TrakId.make("t1")), worktree },
  log,
})

/** One piece of a spawn coming back, with the commit it kept on its own branch. */
const landed = (step: number, child: number, kept: CommitSha): Event =>
  Events.childLanded({
    step,
    child,
    id: TrakId.make(`t1-${String(child)}`),
    branch: BranchName.make(`trak/t1-${String(child)}`),
    sha: kept,
    artifacts: [],
    decisions: [],
    handUp: undefined,
  })

describe("what the at parameter is allowed to say", () => {
  it("reads the three forms the picker offers", () => {
    expect(requestedAt("all")).toBe("all")
    expect(requestedAt("uncommitted")).toBe("uncommitted")
    expect(requestedAt("3")).toBe(3)
  })

  it("takes an absent parameter as the whole branch", () => {
    // The one slice every trak can answer, and what a caller with nothing
    // particular in mind means.
    expect(requestedAt(undefined)).toBe("all")
  })

  it("refuses anything else, rather than guessing a slice", () => {
    // A 400, and deliberately not an empty answer: *I do not know what you asked
    // for* and *there is nothing there* are different sentences, and only one of
    // them is about the work.
    expect(requestedAt("HEAD~1")).toBeUndefined()
    expect(requestedAt("-1")).toBeUndefined()
    expect(requestedAt("2.5")).toBeUndefined()
    expect(requestedAt("")).toBeUndefined()
  })
})

describe("the whole branch, and what is not on it yet", () => {
  it("is the recorded base against the branch, with no merge-base asked", () => {
    // The exact fork commit is already written down, which is why no branch name
    // is stored anywhere and no merge-base runs.
    const { trak, log } = trakWith([])
    expect(rangeFor(trak, log, "all")).toEqual({ _tag: "Branch", worktree })
  })

  it("asks the checkout for the uncommitted slice, and nothing else does", () => {
    const { trak, log } = trakWith([])
    expect(rangeFor(trak, log, "uncommitted")).toEqual({ _tag: "Uncommitted", worktree })
  })

  it("has nothing to read at all for a trak that never got a checkout", () => {
    const trak: Trak = emptyTrak(TrakId.make("t1"))
    expect(rangeFor(trak, [], "all")).toBeUndefined()
    expect(rangeFor(trak, [], 1)).toBeUndefined()
  })
})

describe("one step's work, between the commits either side of it", () => {
  it("runs from the base for the first position that committed", () => {
    const { trak, log } = trakWith([Events.workCommitted(sha("aaa"), 1)])
    expect(rangeFor(trak, log, 1)).toEqual({ _tag: "Commits", from: BASE, to: sha("aaa") })
  })

  it("runs from the previous position's commit for every one after", () => {
    const { trak, log } = trakWith([
      Events.workCommitted(sha("aaa"), 1),
      Events.workCommitted(sha("bbb"), 2),
    ])
    expect(rangeFor(trak, log, 2)).toEqual({ _tag: "Commits", from: sha("aaa"), to: sha("bbb") })
  })

  it("is an empty range for a step that changed nothing", () => {
    // `Vcs.commitWork` reads its answer off the branch rather than off what it
    // just committed, so a step that wrote nothing reports the sha the step
    // before it did. Skipping back to the last *different* sha would show that
    // earlier step's work under this one's name; the previous position's sha
    // gives `from === to`, which is an empty diff — what actually happened.
    const { trak, log } = trakWith([
      Events.workCommitted(sha("aaa"), 1),
      Events.workCommitted(sha("aaa"), 2),
    ])
    expect(rangeFor(trak, log, 2)).toEqual({ _tag: "Commits", from: sha("aaa"), to: sha("aaa") })
  })

  it("covers a retried step whole, rather than only its second attempt", () => {
    // A restart commits again under the same index, so the log carries two.
    // Diffing against the first would show the retry alone and hide everything
    // the failed attempt had already kept.
    const { trak, log } = trakWith([
      Events.workCommitted(sha("aaa"), 1),
      Events.workCommitted(sha("bbb"), 2),
      Events.workCommitted(sha("ccc"), 2),
    ])
    expect(rangeFor(trak, log, 2)).toEqual({ _tag: "Commits", from: sha("aaa"), to: sha("ccc") })
  })

  it("counts a commit with no position as a commit like any other", () => {
    // The composer's, which the log records with no `step` — it is still work on
    // the branch, so the step after it starts where it left off.
    const { trak, log } = trakWith([
      Events.workCommitted(sha("aaa")),
      Events.workCommitted(sha("bbb"), 1),
    ])
    expect(rangeFor(trak, log, 1)).toEqual({ _tag: "Commits", from: sha("aaa"), to: sha("bbb") })
  })

  it("spans every piece's merge at a spawn whose children have joined", () => {
    // A spawn keeps its work like any other position: `ChildrenJoined` decides
    // `keepStep` at the spawn's own index, so `CommitWork` runs there and the sha
    // it reports is the parent's branch tip once all three merges have landed.
    // The near end is still the *previous position's* commit, which is what makes
    // the range the join rather than whichever merge went last.
    //
    // The spawn and the landings are written out because they are what a reader
    // checks the fixture against — `keptIn` ignores them, so a case with only the
    // `WorkCommitted` could not be told from the agent turn above. They also carry
    // shas of their own, and none of them is an end of this range: a piece's
    // commit is on the piece's branch, and only the merge of it is on this one.
    const { trak, log } = trakWith([
      Events.workCommitted(sha("aaa"), 1),
      Events.workCommitted(sha("bbb"), 2),
      Events.childrenSpawned(3, [TrakId.make("t1-0"), TrakId.make("t1-1")]),
      landed(3, 0, sha("piece0")),
      landed(3, 1, sha("piece1")),
      Events.childrenJoined(3, [sha("merge0"), sha("merge1")]),
      Events.workCommitted(sha("tip"), 3),
    ])
    expect(rangeFor(trak, log, 3)).toEqual({ _tag: "Commits", from: sha("bbb"), to: sha("tip") })
  })

  it("has nothing at a spawn whose children have not joined", () => {
    // The same log with the join and the commit cut off it, which is what a spawn
    // being watched looks like. There is no sha for the position yet, so the
    // picker offers it no row and the route answers empty rather than reaching
    // for a piece's own commit.
    const { trak, log } = trakWith([
      Events.workCommitted(sha("bbb"), 2),
      Events.childrenSpawned(3, [TrakId.make("t1-0"), TrakId.make("t1-1")]),
      landed(3, 0, sha("piece0")),
    ])
    expect(rangeFor(trak, log, 3)).toBeUndefined()
  })

  it("has nothing for a position that kept nothing", () => {
    // A compose has no sha of its own, and neither has a step whose commit came
    // back empty — nor a position the plan never reached. An empty answer, not a
    // failure. The un-joined spawn is the case above, which is a different log
    // rather than another reading of this one.
    const { trak, log } = trakWith([
      Events.workCommitted(undefined, 1),
      Events.workCommitted(sha("bbb"), 2),
    ])
    expect(rangeFor(trak, log, 1)).toBeUndefined()
    expect(rangeFor(trak, log, 7)).toBeUndefined()
  })
})

describe("which form of the slice a request asks for", () => {
  it("reads view and the repeated path", () => {
    expect(requestedForm(undefined, [])).toStrictEqual(ChangesForm.Whole())
    expect(requestedForm("summary", [])).toStrictEqual(ChangesForm.Summary())
    expect(requestedForm("counts", [])).toStrictEqual(ChangesForm.Counts())
    expect(requestedForm(undefined, ["a", "b"])).toStrictEqual(
      ChangesForm.Paths({ paths: ["a", "b"] }),
    )
  })

  it("refuses a view it does not know, and a view beside paths", () => {
    expect(requestedForm("everything", [])).toBeUndefined()
    expect(requestedForm("summary", ["a"])).toBeUndefined()
  })
})

/** A file of `lines` added lines in one hunk. */
const fileOf = (
  path: string,
  lines: number,
  change: FileChangeDto["change"] = "modified",
): FileChangeDto => ({
  path,
  change,
  additions: lines,
  deletions: 0,
  binary: false,
  hunks: [
    {
      oldStart: 0,
      oldCount: 0,
      newStart: 1,
      newCount: lines,
      heading: "",
      lines: Array.from({ length: lines }, (_, i) => ({
        kind: "add" as const,
        text: `line ${String(i)}`,
        newLine: i + 1,
      })),
    },
  ],
})

const sliceOf = (files: readonly FileChangeDto[]): ChangesDto => ({
  at: "all",
  files,
  omittedFiles: 3,
})

const sentLines = (changes: ChangesDto): Record<string, number | string> =>
  Object.fromEntries(
    changes.files.map((f) => [
      f.path,
      f.omitted ?? f.hunks.reduce((n, h) => n + h.lines.length, 0),
    ]),
  )

describe("the summary", () => {
  it("sends lines for the leading cards until the budget is spent, and defers the rest", () => {
    const slice = sliceOf([fileOf("a.ts", 30), fileOf("b.ts", 30), fileOf("c.ts", 30)])
    const summary = summaryOf(slice, 50)
    // The second file crosses the budget and is still sent whole.
    expect(sentLines(summary)).toStrictEqual({ "a.ts": 30, "b.ts": 30, "c.ts": "deferred" })
    expect(summary.files.map((f) => [f.additions, f.deletions])).toStrictEqual([
      [30, 0],
      [30, 0],
      [30, 0],
    ])
    expect(summary.omittedFiles).toBe(3)
  })

  it("spends the budget in card order, folders first, and nothing on a deleted file", () => {
    // Wire order is by path, where `lib/a.ts` precedes `lib/b/c.ts`; the cards put `b/` first.
    const slice = sliceOf([
      fileOf("gone.ts", 5, "deleted"),
      fileOf("lib/a.ts", 10),
      fileOf("lib/b/c.ts", 10),
    ])
    expect(sentLines(summaryOf(slice, 10))).toStrictEqual({
      "gone.ts": "deferred",
      "lib/a.ts": "deferred",
      "lib/b/c.ts": 10,
    })
  })

  it("leaves a file with its own reason for no lines as it was", () => {
    const big: FileChangeDto = { ...fileOf("big.ts", 0), omitted: "too-large", hunks: [] }
    expect(summaryOf(sliceOf([big]), 0).files).toStrictEqual([big])
  })
})

describe("the card order the summary follows", () => {
  it("puts a folder before a file beside it, and keeps the wire's order otherwise", () => {
    const paths = ["README.md", "lib/a.ts", "lib/b/c.ts", "lib/b-d/e.ts", "z/y.ts"]
    expect(paths.toSorted(treeCompare)).toStrictEqual([
      "lib/b-d/e.ts",
      "lib/b/c.ts",
      "lib/a.ts",
      "z/y.ts",
      "README.md",
    ])
  })
})

describe("the count and the named files", () => {
  it("counts every file and sends no lines", () => {
    const counted = countsOf(sliceOf([fileOf("a.ts", 3), fileOf("b.ts", 4)]))
    expect(counted.files.every((f) => f.hunks.length === 0 && f.omitted === "deferred")).toBe(true)
    expect(counted.files).toHaveLength(2)
    expect(counted.omittedFiles).toBe(3)
  })

  it("answers only the named files, whole, and no count of the slice", () => {
    const named = pathsOf(sliceOf([fileOf("a.ts", 3), fileOf("b.ts", 4)]), ["b.ts", "nope.ts"])
    expect(sentLines(named)).toStrictEqual({ "b.ts": 4 })
    expect(named.omittedFiles).toBeUndefined()
  })
})
