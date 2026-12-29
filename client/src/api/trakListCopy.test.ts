/**
 * The remembered trak lists against a real `localStorage`: how old a copy may be, whose it
 * is, what each deletion reaches, and that a storage or a copy that fails is only no copy.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { trakLabel } from "../format/trakLabel"
import {
  makeAgent,
  makeDeploy,
  makeGoal,
  makeHostedProcess,
  makeHostGit,
  makeListing,
  makePullRequestSummary,
  makeText,
  makeTrak,
} from "../fixtures"
import {
  clearingMarker,
  clearTrakListCopies,
  COPY_MS,
  forgetTrakListCopy,
  readTrakListCopy,
  saveTrakListCopy,
  sweepTrakListCopies,
  watchTrakListCopy,
  type TrakListCopy,
} from "./trakListCopy"
import type { TrakStateDto, TrakSummaryDto } from "./types"

const NOW = 1_760_000_000_000
const A = "/p/a/"
const B = "/p/b/"
const KEY_A = "/p/a/orkestra_trak_list"

const copyOf = (over: Partial<TrakListCopy> = {}): TrakListCopy => ({
  list: { traks: [makeTrak({ id: "t-1", title: "Ship the rail" })], archived: 2 },
  goals: { goals: [makeGoal()] },
  agents: [],
  forge: makeListing(),
  pulls: [{ branch: "trak/a", at: NOW }],
  files: [["t-1", 3]],
  git: makeHostGit(),
  usage: [],
  processes: [],
  ...over,
})

const titleAt = (base: string, person: string | undefined, now = NOW): string | undefined =>
  readTrakListCopy(base, person, now)?.list.traks[0]?.title

const SECRET = "do-not-keep"

const RUNNER = { said: SECRET, file: SECRET, verb: SECRET, stderr: SECRET }
const REFUSED = { write: "push", ref: SECRET, tool: "git", lines: [SECRET] } as const
const PULL = makePullRequestSummary({ title: SECRET, url: SECRET })
const PEOPLE = [{ user: "u-1", login: "kit", name: SECRET }]

type Failed = Extract<TrakStateDto, { readonly _tag: "Failed" }>

/** Every field a failed row's label is chosen by. */
const FAILURES: readonly (readonly [string, Partial<Failed>])[] = [
  ["setup", { setup: SECRET }],
  ["limited", { runner: { ...RUNNER, kind: "limited" } }],
  ["unreachable", { runner: { ...RUNNER, kind: "unreachable" } }],
  ["absent", { runner: { ...RUNNER, kind: "absent" } }],
  ["lost", { runner: { ...RUNNER, kind: "lost" } }],
  ["failed", { runner: { ...RUNNER, kind: "failed" } }],
  ["runners only", { runnersOnly: SECRET }],
  ["changes left behind", { carried: SECRET }],
  ["GitHub refused", { github: REFUSED }],
]

const secretRow = (over: Partial<TrakSummaryDto>): TrakSummaryDto =>
  makeTrak({ title: "Drawn", description: SECRET, ...over })

/** Every free-text field of the copied answers that the list does not draw. */
const SECRETS: TrakListCopy = {
  list: {
    traks: [
      secretRow({
        running: true,
        activity: [makeText({ text: SECRET })],
        envelope: SECRET,
        worktreePath: SECRET,
      }),
      ...FAILURES.map(([, over]) =>
        secretRow({ state: { _tag: "Failed", kind: "worktree", error: SECRET, ...over } }),
      ),
      secretRow({ state: { _tag: "Abandoning", reason: SECRET } }),
      secretRow({ state: { _tag: "Abandoned", reason: SECRET } }),
      secretRow({
        autoMerge: {
          sentBack: 1,
          limit: 3,
          stopped: { _tag: "Refused", why: SECRET, github: REFUSED },
        },
        deploy: makeDeploy({ url: SECRET, version: SECRET, detail: SECRET, text: SECRET }),
      }),
      secretRow({
        autoMerge: { sentBack: 1, limit: 3, stopped: { _tag: "Checks", failed: [SECRET] } },
        preparing: { _tag: "Creating", runner: SECRET },
        seam: {
          action: "stop",
          phase: "waiting",
          attempt: 1,
          since: 0,
          lastError: { kind: "lost", said: SECRET },
        },
      }),
    ],
    archived: 0,
    people: PEOPLE,
  },
  goals: {
    goals: [
      makeGoal({
        file: SECRET,
        asked: SECRET,
        finished: SECRET,
        from: SECRET,
        done: SECRET,
        parent: { id: "g", title: SECRET },
        draft: { file: SECRET, title: SECRET, line: SECRET, finished: SECRET, limits: {} },
        state: { _tag: "Failed", reason: SECRET },
        plan: [{ title: SECRET, description: SECRET, mode: "auto" }],
        subgoalPlan: [{ title: "Drawn", line: SECRET, finished: SECRET }],
        traks: [{ id: "t", title: SECRET, mode: "auto", status: "live" }],
        escalation: { questions: [{ question: SECRET, options: [] }] },
        action: { title: SECRET, steps: [SECRET], why: SECRET },
        pull: { url: SECRET, base: "main", fixing: [] },
        messages: [{ id: "m", message: SECRET }],
      }),
      makeGoal({ state: { _tag: "Dropped", reason: SECRET } }),
      makeGoal({ title: SECRET, line: SECRET, dismissed: true }),
    ],
    people: PEOPLE,
  },
  agents: [makeAgent({ description: SECRET })],
  forge: makeListing({ entries: [{ branch: "trak/a", pull: PULL }] }),
  pulls: [{ branch: "trak/a", pull: PULL, at: NOW }],
  files: [],
  git: makeHostGit({
    failure: {
      action: "push",
      message: SECRET,
      at: NOW,
      github: { ...REFUSED, ref: "main" },
    },
  }),
  processes: [
    makeHostedProcess({
      description: SECRET,
      log: SECRET,
      state: { _tag: "DidNotComeUp", port: 1, startedAt: 0, at: 0, reason: `exited 1\n${SECRET}` },
    }),
  ],
}

/** `localStorage` with one member that throws, as a full quota or a refused storage does. */
const broken = (member: "getItem" | "setItem" | "removeItem"): void => {
  const real = window.localStorage
  vi.stubGlobal(
    "localStorage",
    new Proxy(real, {
      get: (_, name) => {
        if (name === member)
          return () => {
            throw new DOMException("no", "QuotaExceededError")
          }
        const value: unknown = Reflect.get(real, name, real)
        if (typeof value !== "function") return value
        const bound: unknown = value.bind(real)
        return bound
      },
    }),
  )
}

beforeEach(() => {
  window.localStorage.clear()
  vi.useFakeTimers({ now: NOW })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("reading a copy back", () => {
  it("answers what was saved, under its own project alone", () => {
    saveTrakListCopy(A, "kit", NOW, copyOf())
    expect(readTrakListCopy(A, "kit", NOW)).toMatchObject({
      list: { traks: [{ id: "t-1", title: "Ship the rail" }], archived: 2 },
      pulls: [{ branch: "trak/a", at: NOW }],
      files: [["t-1", 3]],
      git: makeHostGit(),
    })
    expect(readTrakListCopy(B, "kit", NOW)).toBeUndefined()
  })

  it("is good up to 24 hours after the engine answered, and deleted past it", () => {
    saveTrakListCopy(A, "kit", NOW, copyOf())
    expect(titleAt(A, "kit", NOW + COPY_MS - 1)).toBe("Ship the rail")
    expect(titleAt(A, "kit", NOW + COPY_MS + 1)).toBeUndefined()
    expect(window.localStorage.getItem(KEY_A)).toBeNull()
  })

  it("counts the day from the answer, not from the writing", () => {
    saveTrakListCopy(A, "kit", NOW - COPY_MS - 1, copyOf())
    expect(titleAt(A, "kit")).toBeUndefined()
  })

  it("is not good when it is stamped later than now, and is deleted", () => {
    saveTrakListCopy(A, "kit", NOW + 1, copyOf())
    saveTrakListCopy(B, "kit", NOW + 1, copyOf())
    expect(titleAt(A, "kit")).toBeUndefined()
    expect(window.localStorage.getItem(KEY_A)).toBeNull()
    sweepTrakListCopies("kit", NOW)
    expect(Object.keys(window.localStorage)).toEqual([])
  })

  it("is not drawn for a different person, and is deleted", () => {
    saveTrakListCopy(A, "kit", NOW, copyOf())
    expect(titleAt(A, "sam")).toBeUndefined()
    expect(titleAt(A, "kit")).toBeUndefined()
  })

  it("draws nothing for an unknown person, and keeps the copy", () => {
    saveTrakListCopy(A, "kit", NOW, copyOf())
    expect(titleAt(A, undefined)).toBeUndefined()
    expect(titleAt(A, "kit")).toBe("Ship the rail")
  })

  it("counts a copy that does not decode as none", () => {
    for (const stored of ["{", "[]", '{"person":"kit"}']) {
      window.localStorage.setItem(KEY_A, stored)
      expect(titleAt(A, "kit")).toBeUndefined()
    }
  })

  it("does not draw another build's copy, and still knows whose it is", () => {
    saveTrakListCopy(A, "kit", NOW, copyOf())
    const stored = window.localStorage.getItem(KEY_A) ?? ""
    const newer = stored.replace('"version":1', '"version":2')
    expect(newer).not.toBe(stored)
    window.localStorage.setItem(KEY_A, newer)
    expect(titleAt(A, "kit")).toBeUndefined()
    sweepTrakListCopies("kit", NOW)
    expect(window.localStorage.getItem(KEY_A)).toBe(newer)
    sweepTrakListCopies("sam", NOW)
    expect(window.localStorage.getItem(KEY_A)).toBeNull()
  })
})

describe("what is written down", () => {
  it("holds no transcript, no output, no chat and no other text the list does not draw", () => {
    saveTrakListCopy(A, "kit", NOW, SECRETS)
    expect(window.localStorage.getItem(KEY_A)).not.toContain(SECRET)
    expect(readTrakListCopy(A, "kit", NOW)?.list.traks).toHaveLength(SECRETS.list.traks.length)
  })

  it("keeps a description the list draws: an untitled trak's, and a piece's", () => {
    const parent = { id: "t-1", step: 0, child: 0, depth: 1 }
    const traks = [
      makeTrak({ description: "untitled" }),
      makeTrak({ title: "Piece", description: "the engine", parent }),
    ]
    saveTrakListCopy(A, "kit", NOW, copyOf({ list: { traks, archived: 0 } }))
    const kept = readTrakListCopy(A, "kit", NOW)?.list.traks.map((t) => t.description)
    expect(kept).toEqual(["untitled", "the engine"])
  })

  it.each(FAILURES)("labels a failed row as the live list does: %s", (_, over) => {
    const state: TrakStateDto = { _tag: "Failed", kind: "worktree", error: "no", ...over }
    saveTrakListCopy(A, "kit", NOW, copyOf({ list: { traks: [makeTrak({ state })], archived: 0 } }))
    const kept = readTrakListCopy(A, "kit", NOW)?.list.traks[0]?.state
    expect(kept && trakLabel(kept, true)).toEqual(trakLabel(state, true))
  })

  it("empties why the forge could not be asked", () => {
    saveTrakListCopy(A, "kit", NOW, copyOf({ forge: { _tag: "ForgeUnavailable", why: SECRET } }))
    expect(readTrakListCopy(A, "kit", NOW)?.forge).toEqual({ _tag: "ForgeUnavailable", why: "" })
  })

  it("ignores a write that throws, and keeps the copy it had", () => {
    saveTrakListCopy(A, "kit", NOW, copyOf())
    broken("setItem")
    expect(() => {
      saveTrakListCopy(A, "kit", NOW + 1, copyOf({ agents: [] }))
    }).not.toThrow()
    expect(titleAt(A, "kit")).toBe("Ship the rail")
  })

  it("counts a storage that cannot be read as no copy", () => {
    saveTrakListCopy(A, "kit", NOW, copyOf())
    broken("getItem")
    expect(titleAt(A, "kit")).toBeUndefined()
  })
})

describe("deleting copies", () => {
  it("clears every project's copy, whoever's it is, and nothing else", () => {
    window.localStorage.setItem("/p/a/orkestra_push_dismissed", "1")
    saveTrakListCopy(A, "kit", NOW, copyOf())
    saveTrakListCopy(B, "sam", NOW, copyOf())
    saveTrakListCopy("/", "kit", NOW, copyOf())
    clearTrakListCopies()
    expect([titleAt(A, "kit"), titleAt(B, "sam"), titleAt("/", "kit")]).toEqual([
      undefined,
      undefined,
      undefined,
    ])
    expect(window.localStorage.getItem("/p/a/orkestra_push_dismissed")).toBe("1")
  })

  it("leaves a marker of its own at each clearing, with the clock standing still", () => {
    const before = clearingMarker()
    clearTrakListCopies()
    const first = clearingMarker()
    forgetTrakListCopy(A)
    expect(before).toBeUndefined()
    expect(first).toBeDefined()
    expect(clearingMarker()).not.toBe(first)
  })

  it("forgets one project's copy and leaves the others", () => {
    saveTrakListCopy(A, "kit", NOW, copyOf())
    saveTrakListCopy(B, "kit", NOW, copyOf())
    forgetTrakListCopy(A)
    expect([titleAt(A, "kit"), titleAt(B, "kit")]).toEqual([undefined, "Ship the rail"])
  })

  it("sweeps the old, somebody else's, and those of projects not kept", () => {
    saveTrakListCopy(A, "kit", NOW, copyOf())
    saveTrakListCopy(B, "kit", NOW, copyOf())
    saveTrakListCopy("/p/old/", "kit", NOW - COPY_MS - 1, copyOf())
    saveTrakListCopy("/p/sam/", "sam", NOW, copyOf())
    sweepTrakListCopies("kit", NOW, new Set([A, "/p/old/", "/p/sam/"]))
    expect(Object.keys(window.localStorage)).toEqual([KEY_A])
  })
})

/** What a browser raises here when another document writes or deletes a key. */
const deleted = (key: string | null, newValue: string | null = null): void => {
  window.dispatchEvent(new StorageEvent("storage", { key, newValue }))
}

describe("watching a copy that is on screen", () => {
  it("says the copy is gone when it is deleted or cleared, here or by another document", () => {
    const gone = vi.fn<() => void>()
    const stop = watchTrakListCopy(A, gone)
    deleted("/p/b/orkestra_trak_list")
    deleted(KEY_A, "a newer copy")
    expect(gone).not.toHaveBeenCalled()
    deleted(KEY_A)
    deleted(null)
    clearTrakListCopies()
    expect(gone).toHaveBeenCalledTimes(3)
    stop()
    deleted(KEY_A)
    clearTrakListCopies()
    expect(gone).toHaveBeenCalledTimes(3)
  })

  it("says so once the copy passes a day old, and not before", () => {
    vi.useFakeTimers({ now: NOW })
    saveTrakListCopy(A, "kit", NOW - COPY_MS + 1000, copyOf())
    const gone = vi.fn<() => void>()
    const stop = watchTrakListCopy(A, gone)
    vi.advanceTimersByTime(1000)
    expect(titleAt(A, "kit", Date.now())).toBe("Ship the rail")
    expect(gone).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(gone).toHaveBeenCalledOnce()
    expect(titleAt(A, "kit", Date.now())).toBeUndefined()
    stop()
    vi.useRealTimers()
  })
})
