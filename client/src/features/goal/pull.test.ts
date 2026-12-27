// Tier 1: what the goal's Pull request tab says, off the goal and the forge's answer.

import { describe, expect, it } from "vitest"
import type { GoalDto, MergeHoldDto, PullRequestDto } from "../../api/types"
import { makeGoal, makeGoalDetail, makePullRequest } from "../../fixtures"
import type { Forge } from "../trak-detail/pull-request/pullRequest"
import { mergeEnds, mergedAs, owedTab, pullBase, pullDrawn, stageWords } from "./pull"

const URL = "https://github.com/o/r/pull/214"

type Pull = NonNullable<GoalDto["pull"]>

const read: NonNullable<Pull["read"]> = {
  number: 214,
  state: "open",
  merging: "clean",
  checks: "passed",
  isDraft: false,
  settled: true,
}

const trak = (id: string, title: string, status: "live" | "landed" = "live") => ({
  id,
  title,
  mode: "smart" as const,
  status,
})

const awaiting = (over: Partial<GoalDto> = {}, pull: Partial<Pull> = {}): GoalDto =>
  makeGoal({
    branch: "goal/search",
    state: { _tag: "AwaitingMerge" },
    pull: { url: URL, base: "main", read, fixing: [], ...pull },
    ...over,
  })

const heard = (pull: PullRequestDto | undefined): Forge => ({
  pull,
  row: undefined,
  at: 1,
  confirmed: true,
  fetching: false,
})

const blockedBy = (...holds: [MergeHoldDto, ...MergeHoldDto[]]): Forge =>
  heard(makePullRequest({ number: 214, mergeVerdict: { _tag: "Blocked", holds } }))

const conflict = { read: { ...read, merging: "conflicting" as const } }

describe("owedTab", () => {
  it("puts a pull request's needs on its tab, the closed one's gate included", () => {
    expect(owedTab(awaiting())).toBe("pull")
    expect(owedTab(awaiting({}, conflict))).toBe("pull")
    expect(owedTab(awaiting({ state: { _tag: "AtGate", gate: "closed" } }))).toBe("pull")
  })

  it("keeps a gate the composer opened in Chat, and a lost turn on Traks", () => {
    expect(owedTab(awaiting({ state: { _tag: "AtGate", gate: "escalation" } }))).toBe("chat")
    expect(owedTab(awaiting({ state: { _tag: "Failed", reason: "lost" } }))).toBe("traks")
  })

  it("owes nothing while checks run or a trak is on the conflict", () => {
    const running = { read: { ...read, checks: "running" as const, settled: undefined } }
    expect(owedTab(awaiting({}, running))).toBeUndefined()
    expect(
      owedTab(awaiting({ traks: [trak("t1", "Fix it")] }, { ...conflict, fixing: ["t1"] })),
    ).toBeUndefined()
  })
})

/** The line under the sentence, where GitHub calls the pull request conflicting. */
const under = (goal: GoalDto) => stageWords(goal, blockedBy({ cause: "conflicting" }), "main").under

const lead = (...holds: [MergeHoldDto, ...MergeHoldDto[]]) =>
  stageWords(awaiting(), blockedBy(...holds), "main").lead

describe("stageWords", () => {
  it("says the work can go in once GitHub allows the merge", () => {
    expect(stageWords(awaiting(), heard(makePullRequest()), "main")).toEqual({
      lead: "The goal's work can go into main.",
      under: "The goal is done when this pull request merges, here or on GitHub.",
    })
  })

  it("says who is on a conflict: a trak, the composer, its question, or nobody", () => {
    const fixing = awaiting({ traks: [trak("t1", "Fix it")] }, { ...conflict, fixing: ["t1"] })
    expect(under(fixing)).toMatch(/^The composer opened a trak to fix it/)
    expect(under(awaiting({ state: { _tag: "Composing" } }, conflict))).toMatch(
      /^The composer is looking at it/,
    )
    expect(under(awaiting({ state: { _tag: "Composing" }, paused: true }, conflict))).toMatch(
      /^The goal is paused/,
    )
    expect(under(awaiting({ state: { _tag: "AtGate", gate: "escalation" } }, conflict))).toBe(
      "The composer is waiting for your answer in Chat.",
    )
    expect(under(awaiting({}, conflict))).toMatch(/^Nothing is working on it/)
    // GitHub says so to this page before the engine's own sweep has read it.
    expect(under(awaiting())).toMatch(/^The composer is told once Orkestra has heard this/)
  })

  it("leads with the cause GitHub names, a conflict before a check", () => {
    expect(lead({ cause: "checks", names: ["verify"] }, { cause: "conflicting" })).toBe(
      "main has changes that conflict with this branch.",
    )
    expect(lead({ cause: "behind" })).toBe("main has moved on, and this branch is behind it.")
    expect(lead({ cause: "checks", names: ["verify"] })).toBe(
      "A check failed on this pull request.",
    )
    expect(lead({ cause: "waiting", names: ["verify"] })).toBe(
      "Waiting for the checks before the work goes into main.",
    )
    expect(lead({ cause: "reviewRequired" })).toBe("GitHub will not merge this yet.")
  })

  it("does not call the goal done on a merge the engine has not heard of", () => {
    const words = stageWords(awaiting(), heard(makePullRequest({ state: "merged" })), "main")
    expect(words.lead).toBe("The goal's work is in main.")
    expect(words.under).toContain("as soon as Orkestra has heard it")
  })

  it("claims nothing about a pull request GitHub could not be asked about", () => {
    const forge = heard({ _tag: "ForgeUnavailable", why: "offline" })
    expect(pullDrawn(forge)).toBe(false)
    expect(stageWords(awaiting(), forge, "main").lead).not.toMatch(/can go|conflict|closed/)
  })
})

describe("mergeEnds", () => {
  const ends = "The goal is then done, and its checkout is removed."

  it("names the traks whose work misses the merge, and no trak that is over", () => {
    expect(mergeEnds({ traks: [trak("t1", "Landed", "landed")] })).toBe(ends)
    expect(mergeEnds({ traks: [trak("t1", "Docs"), trak("t2", "Landed", "landed")] })).toBe(
      `${ends} “Docs” still runs, and its work will miss this merge.`,
    )
    expect(mergeEnds({ traks: [trak("t1", "Docs"), trak("t2", "Tests")] })).toBe(
      `${ends} 2 traks still run, and their work will miss this merge: “Docs” and “Tests”.`,
    )
  })
})

describe("mergedAs", () => {
  it("names the pull request that merged and the branch it went into", () => {
    const opened = { _tag: "GoalPullOpened", url: URL, base: "main" } as const
    expect(mergedAs([opened, { _tag: "GoalPullMerged", url: URL }])).toBe("#214 merged into main")
    expect(mergedAs([opened])).toBeUndefined()
  })
})

describe("pullBase", () => {
  it("prefers the branch the pull request is open into over the default branch", () => {
    const goal = makeGoal({ branch: "goal/search" })
    expect(pullBase(makeGoalDetail({ goal, base: "main" }))).toBe("main")
    expect(pullBase(makeGoalDetail({ goal: awaiting({}, { base: "trunk" }), base: "main" }))).toBe(
      "trunk",
    )
    expect(pullBase(makeGoalDetail({ goal }))).toBeUndefined()
  })
})
