import { describe, expect, it } from "vitest"
import { SessionId } from "../../agent/types/session.js"
import { BranchName, CommitSha, KeptWork, WorktreePath } from "../../vcs/index.js"
import { type Event, Events } from "./event.js"
import { atLastCommit, droppedAtLastCommit, keptWork, recordedCommit } from "./kept-work.js"
import { emptyTrak, type Trak, TrakId, TrakState } from "./trak.js"

const base = CommitSha.make("b".repeat(40))
const head = CommitSha.make("c".repeat(40))
const trak: Trak = {
  ...emptyTrak(TrakId.make("t")),
  worktree: { path: WorktreePath.make("/tmp/wt"), branch: BranchName.make("trak/t"), base },
  state: TrakState.Closing({ merged: undefined }),
}
const session = SessionId.make("s")
const turn = Events.checksPassed(1, ["verify"])

describe("what the log says of a trak's work as it is archived", () => {
  it("is at the last commit where nothing ran after it", () => {
    const history: Event[] = [
      turn,
      Events.workCommitted(head, 1),
      Events.worktreeFailed("fetch trak branch: lost"),
      Events.restarted(undefined),
      Events.closed(),
    ]
    expect(keptWork(trak, history, false)).toEqual(KeptWork.At({ head }))
  })

  it("is at the base where the last commit kept nothing", () => {
    expect(keptWork(trak, [Events.workCommitted(undefined)], false)).toEqual(
      KeptWork.At({ head: base }),
    )
  })

  it("is unsure, naming what ran, where a check ran after the last commit", () => {
    const history = [Events.workCommitted(head, 0), turn]
    expect(keptWork(trak, history, false)).toEqual(
      KeptWork.Unsure({ why: "ChecksPassed at step 1 ran after the last commit" }),
    )
  })

  it("is unsure where a restart ended a turn that wrote no ending", () => {
    const history = [Events.workCommitted(head, 0), Events.restarted(SessionId.make("s"), 2)]
    expect(keptWork(trak, history, false)._tag).toBe("Unsure")
  })

  it("is unsure where work ran and nothing was ever committed", () => {
    expect(keptWork(trak, [turn], false)).toEqual(
      KeptWork.Unsure({ why: "ChecksPassed at step 1 ran with nothing committed" }),
    )
  })

  it("is merged on the forge's word, on the close's, or on a landing, whatever ran since", () => {
    const history = [Events.workCommitted(head, 0), turn]
    expect(keptWork(trak, history, true)).toEqual(KeptWork.Merged())
    const closedMerged = { ...trak, state: TrakState.Closing({ merged: head }) }
    expect(keptWork(closedMerged, history, false)).toEqual(KeptWork.Merged())
    expect(keptWork({ ...trak, landed: { sha: head } }, history, false)).toEqual(KeptWork.Merged())
  })
})

describe("the commit a drop must not lose", () => {
  it("is the newest one recorded, a later commit of nothing read past", () => {
    const later = CommitSha.make("d".repeat(40))
    const commits = [head, later, undefined].map((sha) => Events.workCommitted(sha))
    expect(recordedCommit(commits)).toBe(later)
  })

  it("is absent where no `WorkCommitted` carries a sha", () => {
    expect(recordedCommit([turn, Events.workCommitted(undefined)])).toBeUndefined()
  })
})

/** A failed seed that killed this turn. */
const seedFailed = (killed: { readonly sessionId?: SessionId; readonly step?: number }) =>
  Events.seedFailed("start sandbox checkout: no space left on device", undefined, killed)

describe("what a drop with nothing to commit from makes of a failed seed", () => {
  const kills = [
    ["a session", { sessionId: session }, "SeedFailed"],
    ["a step", { step: 1 }, "SeedFailed at step 1"],
  ] as const

  it.each(kills)("reads past one that names %s, and says what may be lost", (_, killed, name) => {
    const committed = [Events.workCommitted(head, 0), seedFailed(killed)]
    expect(droppedAtLastCommit(trak, committed)).toEqual({
      kept: KeptWork.At({ head }),
      mayLose: `${name} ran after the last commit`,
    })
    expect(droppedAtLastCommit(trak, [seedFailed(killed)])).toEqual({
      kept: KeptWork.At({ head: base }),
      mayLose: `${name} ran with nothing committed`,
    })
  })

  it.each(kills)("is unsure where work ran before or after one that names %s", (_, killed) => {
    const unsure = {
      kept: KeptWork.Unsure({ why: "ChecksPassed at step 1 ran after the last commit" }),
      mayLose: undefined,
    }
    const committed = Events.workCommitted(head, 0)
    expect(droppedAtLastCommit(trak, [committed, turn, seedFailed(killed)])).toEqual(unsure)
    expect(droppedAtLastCommit(trak, [committed, seedFailed(killed), turn])).toEqual(unsure)
  })

  it.each(kills)("leaves every other reader unsure of one that names %s", (_, killed, name) => {
    const why = `${name} ran with nothing committed`
    expect(atLastCommit(trak, [seedFailed(killed)])).toEqual(KeptWork.Unsure({ why }))
    expect(keptWork(trak, [seedFailed(killed)], false)).toEqual(KeptWork.Unsure({ why }))
  })

  it("loses nothing to one that names no turn", () => {
    expect(droppedAtLastCommit(trak, [Events.seedFailed("no space")])).toEqual({
      kept: KeptWork.At({ head: base }),
      mayLose: undefined,
    })
  })

  it("is unsure of a setup's failure, a restart and a stop that name a session", () => {
    const outcome = { passed: false, output: "no lockfile", command: "setup.sh" }
    for (const ended of [
      Events.setupFailed("setup failed", outcome, { sessionId: session }),
      Events.restarted(session),
      Events.stopped(session, undefined),
    ]) {
      expect(droppedAtLastCommit(trak, [ended]).kept).toEqual(
        KeptWork.Unsure({ why: `${ended._tag} ran with nothing committed` }),
      )
    }
  })
})
