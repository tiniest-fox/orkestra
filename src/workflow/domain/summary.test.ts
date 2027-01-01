// The format number's guard: the summaries a fixed set of logs gives, written out.
//
// The logs are as a store holds them, encoded, rather than built with `Events`, because what
// a summary depends on starts at the decode. The expected values are written out rather than
// kept as a snapshot, which `vitest -u` would rewrite without anyone raising the number.

import { Option, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Event, Events } from "./event.js"
import { replayHistory } from "./replay.js"
import { decodeSummary, summaryOf, TrakSummary } from "./summary.js"
import { TrakId } from "./trak.js"

const id = TrakId.make("t")
const encoded = Schema.encodeSync(Schema.parseJson(TrakSummary))
const decodeLog = Schema.decodeUnknownSync(Schema.Array(Event))

const LOGS = {
  // A root with an owner and a share, abandoned from its plan gate.
  root: [
    { _tag: "TrakCreated", description: "fix the login page", mode: "manual", owner: "gh:1" },
    { _tag: "ShareChanged", user: "gh:2", to: "watch" },
    { _tag: "ShareChanged", user: "gh:3", to: "ask" },
    { _tag: "ShareChanged", user: "gh:2", to: "drive" },
    { _tag: "ShareChanged", user: "gh:3", to: "none" },
    { _tag: "WorktreeReady", worktree: { path: "/w", branch: "trak/t", base: "b0" } },
    {
      _tag: "ComposerReturned",
      sessionId: "s-1",
      output: {
        type: "proposal",
        title: "Write it up",
        steps: [{ agent: "work", instruction: "x" }],
      },
    },
    { _tag: "Abandoned", reason: "no" },
    { _tag: "WorktreeRemoved" },
  ],
  // One whose finish proposed a goal that nothing has opened.
  proposing: [
    { _tag: "TrakCreated", description: "look into it", mode: "manual", owner: "gh:1" },
    { _tag: "WorktreeReady", worktree: { path: "/w", branch: "trak/t", base: "b0" } },
    {
      _tag: "ComposerReturned",
      sessionId: "s-1",
      output: { type: "finished", reason: "done", goal: "Speed up\n" },
    },
    { _tag: "HumanActed", step: 0, action: { _tag: "Approve" } },
    { _tag: "WorkCommitted" },
    { _tag: "Closed" },
    { _tag: "WorktreeRemoved" },
  ],
  // A goal's trak that committed nothing and closed, with the hand-off that went to its goal.
  goalTrak: [
    {
      _tag: "TrakCreated",
      description: "one of a goal's",
      goal: "g-1",
      mode: "smart",
      owner: "gh:1",
    },
    { _tag: "WorktreeReady", worktree: { path: "/w", branch: "trak/t", base: "b0" } },
    {
      _tag: "ComposerReturned",
      sessionId: "s-1",
      output: { type: "finished", reason: "done", handOff: ["fix the hook"] },
    },
    { _tag: "HumanActed", step: 0, action: { _tag: "Approve" } },
    { _tag: "HandedOff", step: 0 },
    { _tag: "WorkCommitted" },
    { _tag: "WorktreeRemoved" },
  ],
  // One opened with nobody named, which merged.
  merged: [
    { _tag: "TrakCreated", description: "tidy the docs", mode: "manual" },
    { _tag: "WorktreeReady", worktree: { path: "/w", branch: "trak/t", base: "b0" } },
    { _tag: "ComposerReturned", sessionId: "s-1", output: { type: "finished", reason: "done" } },
    { _tag: "HumanActed", step: 0, action: { _tag: "Approve" } },
    { _tag: "WorkCommitted", sha: "c1" },
    { _tag: "Merged" },
    { _tag: "WorkMerged", sha: "c2" },
    { _tag: "WorktreeRemoved" },
  ],
  // One being abandoned, whose composer was never told what came of a hand-off it proposed.
  owing: [
    { _tag: "TrakCreated", description: "look around", mode: "manual" },
    { _tag: "HandOffProposed", id: "h1", description: "x" },
    { _tag: "HandOffDecided", id: "h1" },
    { _tag: "Abandoned", reason: "no" },
  ],
  // A child its parent dropped.
  child: [
    {
      _tag: "TrakCreated",
      description: "one piece",
      parent: { id: "root", step: 0, child: 0, depth: 1 },
      plan: {
        type: "proposal",
        title: "Write it up",
        steps: [{ agent: "work", instruction: "x" }],
      },
      mode: "manual",
      owner: "gh:1",
      split: { instruction: "split it", pieces: [{ name: "a", instruction: "x" }] },
      decisions: [],
      artifacts: [],
    },
    { _tag: "Abandoned", reason: "dropped" },
    { _tag: "WorktreeRemoved" },
  ],
}

/**
 * What each log's summary is, `format` included. **If a case here fails, raise
 * `SUMMARY_FORMAT` and then write the new values, never the values alone**: every store in
 * use holds summaries of the old meaning, and the number is the only thing that retires them.
 */
const SUMMARIES = {
  root: {
    format: 1,
    events: 9,
    title: "Write it up",
    parentless: true,
    owed: {
      underway: false,
      watched: false,
      conversation: false,
      proposal: false,
      outcome: { outcome: "ended" },
      handOffs: [],
    },
    owner: "gh:1",
    shares: [["gh:2", "drive"]],
  },
  proposing: {
    format: 1,
    events: 7,
    title: "look into it",
    parentless: true,
    owed: {
      underway: false,
      watched: false,
      conversation: false,
      proposal: true,
      outcome: { outcome: "ended" },
      handOffs: [],
    },
    owner: "gh:1",
    shares: [],
  },
  goalTrak: {
    format: 1,
    events: 7,
    title: "one of a goal's",
    parentless: true,
    owed: {
      underway: false,
      watched: false,
      conversation: false,
      proposal: false,
      outcome: { outcome: "ended" },
      handOffs: [{ step: 0, handOff: ["fix the hook"] }],
    },
    owner: "gh:1",
    shares: [],
    above: { goal: "g-1" },
  },
  merged: {
    format: 1,
    events: 8,
    title: "tidy the docs",
    parentless: true,
    owed: {
      underway: false,
      watched: false,
      conversation: false,
      proposal: false,
      outcome: { outcome: "landed" },
      handOffs: [],
    },
    shares: [],
  },
  owing: {
    format: 1,
    events: 4,
    title: "look around",
    parentless: true,
    owed: {
      underway: false,
      watched: false,
      conversation: true,
      proposal: false,
      outcome: {},
      handOffs: [],
    },
    shares: [],
  },
  child: {
    format: 1,
    events: 3,
    title: "Write it up",
    parentless: false,
    owed: {
      underway: false,
      watched: false,
      conversation: false,
      proposal: false,
      outcome: { outcome: "ended" },
      handOffs: [],
    },
    owner: "gh:1",
    shares: [],
    above: { trak: "root" },
  },
}

const summarized = (log: unknown) => {
  const events = decodeLog(log)
  const summary = summaryOf(replayHistory(id, events), events.length)
  if (summary === undefined) throw new Error("the log is not of an archived trak")
  return summary
}

const madeOf = (...log: readonly Event[]) => summaryOf(replayHistory(id, log), log.length)

describe("a trak's summary", () => {
  it("is what this format number says it is, for each of the fixed logs", () => {
    const made = Object.fromEntries(
      Object.entries(LOGS).map(([name, log]): [string, unknown] => [
        name,
        JSON.parse(encoded(summarized(log))),
      ]),
    )
    expect(made).toStrictEqual(SUMMARIES)
  })

  it("reads back whole from the text a store keeps", () => {
    for (const log of Object.values(LOGS)) {
      const summary = summarized(log)
      const back = decodeSummary(encoded(summary))
      expect(Option.getOrUndefined(back)).toStrictEqual(summary)
    }
  })

  it("is made for an archived trak alone, whatever its log's last event is", () => {
    const born = Events.trakCreated("x")
    expect(madeOf(born)).toBeUndefined()
    expect(madeOf(born, Events.abandoned("no"))).toMatchObject({ format: 1, events: 2, title: "x" })
    // An archive that failed puts its trak back on the list.
    expect(
      madeOf(born, Events.abandoned("no"), Events.worktreeFailed("git refused")),
    ).toBeUndefined()
  })
})
