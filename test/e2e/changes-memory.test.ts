// What `ChangesMemory` holds, for how long, and when it reads git: the real layer over a
// `Vcs` that counts its reads, on Effect's `TestClock`.

import { Effect, Layer, Ref, TestClock, TestContext } from "effect"
import { describe, expect, it } from "vitest"
import { ChangesMemory, ChangesMemoryLayer } from "../../src/app/changes-memory.js"
import {
  BranchName,
  type Changes,
  ChangeRange,
  CommitSha,
  WorktreePath,
} from "../../src/vcs/index.js"
import { NoVcsLayer } from "../../src/vcs/adapters/none.js"
import { Vcs } from "../../src/vcs/ports/vcs.js"

const MIB = 1024 * 1024

const commits = (name: string): ChangeRange =>
  ChangeRange.Commits({ from: CommitSha.make("base"), to: CommitSha.make(name) })

const worktree = {
  path: WorktreePath.make("/checkout"),
  branch: BranchName.make("trak/one"),
  base: CommitSha.make("base"),
}
const uncommitted = ChangeRange.Uncommitted({ worktree })
const branch = ChangeRange.Branch({ worktree })

/** One added file of `count` lines, each `text`. */
const sliceOf = (count: number, text: string): Changes => ({
  files: [
    {
      path: "a.ts",
      change: "added",
      additions: count,
      deletions: 0,
      binary: false,
      hunks: [
        {
          oldStart: 0,
          oldCount: 0,
          newStart: 1,
          newCount: count,
          heading: "",
          lines: Array.from({ length: count }, (_, at) => ({
            kind: "add" as const,
            text,
            newLine: at + 1,
          })),
        },
      ],
    },
  ],
})

const SMALL = sliceOf(1, "one line")

/** Over the memory, with `reads` answering how many times git has been read. */
const remembering = <A, E>(
  answer: (range: ChangeRange) => Changes,
  body: (reads: Effect.Effect<number>) => Effect.Effect<A, E, ChangesMemory>,
): Promise<A> =>
  Effect.gen(function* () {
    const count = yield* Ref.make(0)
    const counting = Layer.effect(
      Vcs,
      Effect.map(Vcs, (vcs) => ({
        ...vcs,
        changes: (range: ChangeRange) =>
          Effect.as(
            Ref.update(count, (n) => n + 1),
            answer(range),
          ),
      })),
    ).pipe(Layer.provide(NoVcsLayer))
    return yield* body(Ref.get(count)).pipe(
      Effect.provide(ChangesMemoryLayer.pipe(Layer.provide(counting))),
    )
  }).pipe(Effect.provide(TestContext.TestContext), Effect.runPromise)

const read = (range: ChangeRange, reuse = true) =>
  Effect.flatMap(ChangesMemory, (memory) => memory.slice(range, reuse))

const readCommits = (names: readonly string[]) =>
  Effect.forEach(names, (name) => read(commits(name)), { discard: true })

/** One more than the count limit. */
const NINE = Array.from({ length: 9 }, (_, at) => `commit-${at}`)

const held = Effect.flatMap(ChangesMemory, (memory) => memory.held)
const slices = Effect.map(held, (now) => now.slices)

describe("how much is held", () => {
  it("drops the oldest slice once the total is over the budget, and keeps the newest", () =>
    remembering(
      () => sliceOf(1, "x".repeat(12 * MIB)),
      (reads) =>
        Effect.gen(function* () {
          yield* readCommits(["one", "two", "three"])
          expect(yield* slices).toBe(2)
          yield* read(commits("three"))
          yield* read(commits("two"))
          expect(yield* reads).toBe(3)
          yield* read(commits("one"))
          expect(yield* reads).toBe(4)
        }),
    ))

  it("counts what a line costs beside its characters", () =>
    remembering(
      () => sliceOf(110_000, ""),
      () =>
        Effect.gen(function* () {
          yield* readCommits(["one", "two", "three"])
          expect(yield* slices).toBe(2)
        }),
    ))

  it("counts two bytes a character for text outside ASCII", () =>
    remembering(
      () => sliceOf(1, "ж".repeat(6 * MIB)),
      () =>
        Effect.gen(function* () {
          yield* readCommits(["one", "two", "three"])
          expect(yield* slices).toBe(2)
        }),
    ))

  it("still limits small slices by count", () =>
    remembering(
      () => SMALL,
      (reads) =>
        Effect.gen(function* () {
          yield* readCommits(NINE)
          expect(yield* slices).toBe(8)
          yield* read(commits("commit-8"))
          yield* read(commits("commit-1"))
          expect(yield* reads).toBe(9)
          yield* read(commits("commit-0"))
          expect(yield* reads).toBe(10)
        }),
    ))

  it("keeps a slice over the budget alone, and answers a read by path from it", () =>
    remembering(
      (range) => (range._tag === "Uncommitted" ? sliceOf(1, "x".repeat(40 * MIB)) : SMALL),
      (reads) =>
        Effect.gen(function* () {
          yield* readCommits(["one", "two"])
          yield* read(uncommitted, false)
          expect(yield* slices).toBe(1)
          yield* read(uncommitted)
          expect(yield* reads).toBe(3)
        }),
    ))
})

describe("what a host reads of it", () => {
  it("answers no slices and no bytes at first, then the slices and what they take together", () =>
    remembering(
      (range) => sliceOf(range._tag === "Uncommitted" ? 1000 : 1, "x".repeat(100)),
      (reads) =>
        Effect.gen(function* () {
          expect(yield* held).toEqual({ slices: 0, bytes: 0 })
          yield* readCommits(["one"])
          const one = yield* held
          expect(one.bytes).toBeGreaterThan(100)
          yield* readCommits(["two"])
          expect(yield* held).toEqual({ slices: 2, bytes: one.bytes * 2 })
          yield* read(uncommitted, false)
          const all = yield* held
          expect(all.slices).toBe(3)
          expect(all.bytes).toBeGreaterThan(one.bytes * 2 + 1000 * 100)
          expect(yield* reads).toBe(3)
        }),
    ))

  it.each([
    ["a slice that can move", uncommitted, "29 seconds"],
    ["a commit range", commits("one"), "59 seconds"],
  ] as const)("does not extend the timer of %s, and answers zero once it ends", (_, range, just) =>
    remembering(
      () => SMALL,
      () =>
        Effect.gen(function* () {
          yield* read(range, false)
          yield* TestClock.adjust(just)
          expect(yield* held).toMatchObject({ slices: 1 })
          yield* TestClock.adjust("1 second")
          expect(yield* held).toEqual({ slices: 0, bytes: 0 })
        }),
    ),
  )

  it("leaves the eviction order as it was", () =>
    remembering(
      () => SMALL,
      (reads) =>
        Effect.gen(function* () {
          yield* readCommits(NINE.slice(0, 8))
          yield* held
          yield* read(commits("commit-8"))
          yield* read(commits("commit-1"))
          expect(yield* reads).toBe(9)
          yield* read(commits("commit-0"))
          expect(yield* reads).toBe(10)
        }),
    ))
})

describe("what a kept slice answers", () => {
  it("answers what git did, with its optional fields as they were", () => {
    const answer: Changes = {
      files: [
        ...sliceOf(2, "naïve ж 😀").files,
        {
          path: "new.bin",
          oldPath: "old.bin",
          change: "renamed",
          additions: 0,
          deletions: 0,
          binary: true,
          omitted: "binary",
          hunks: [],
        },
      ],
      omittedFiles: 3,
    }
    return remembering(
      () => answer,
      () =>
        Effect.gen(function* () {
          expect(yield* read(uncommitted, false)).toStrictEqual(answer)
          expect(yield* read(uncommitted)).toStrictEqual(answer)
        }),
    )
  })

  it("reads git again for a summary of a slice that can move", () =>
    remembering(
      () => SMALL,
      (reads) =>
        Effect.gen(function* () {
          yield* read(uncommitted, false)
          yield* read(uncommitted, false)
          expect(yield* reads).toBe(2)
          expect(yield* slices).toBe(1)
        }),
    ))
})

// Each of these moves the clock to the release and then asserts on `held` with no read between,
// so what is asserted is the timer and never a read that found an old entry.
describe("when a slice is released", () => {
  it.each([
    ["uncommitted", uncommitted],
    ["branch", branch],
  ])("releases the %s slice 30 seconds after git was read, whatever read it since", (_, range) =>
    remembering(
      () => SMALL,
      (reads) =>
        Effect.gen(function* () {
          yield* read(range, false)
          yield* TestClock.adjust("29 seconds")
          yield* read(range)
          expect(yield* reads).toBe(1)
          expect(yield* slices).toBe(1)
          yield* TestClock.adjust("1 second")
          expect(yield* slices).toBe(0)
        }),
    ),
  )

  it("releases a commit range 60 seconds after its last read", () =>
    remembering(
      () => SMALL,
      (reads) =>
        Effect.gen(function* () {
          yield* read(commits("one"))
          yield* TestClock.adjust("59 seconds")
          yield* read(commits("one"))
          yield* TestClock.adjust("59 seconds")
          expect(yield* reads).toBe(1)
          expect(yield* slices).toBe(1)
          yield* TestClock.adjust("1 second")
          expect(yield* slices).toBe(0)
        }),
    ))

  it("holds a slice that replaced another past the first one's time", () =>
    remembering(
      () => SMALL,
      (reads) =>
        Effect.gen(function* () {
          yield* read(uncommitted, false)
          yield* TestClock.adjust("20 seconds")
          yield* read(uncommitted, false)
          yield* TestClock.adjust("20 seconds")
          expect(yield* slices).toBe(1)
          yield* read(uncommitted)
          expect(yield* reads).toBe(2)
          yield* TestClock.adjust("10 seconds")
          expect(yield* slices).toBe(0)
        }),
    ))
})
