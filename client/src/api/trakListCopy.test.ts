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
  clearTrakListCopies,
  COPY_MS,
  forgetTrakListCopy,
  readTrakListCopy,
  saveTrakListCopy,
  sweepTrakListCopies,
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

/** Every answer given at `at`. */
const save = (base: string, person: string, at: number, copy: TrakListCopy): void => {
  saveTrakListCopy(base, person, { list: at, goals: at }, copy)
}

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
    save(A, "kit", NOW, copyOf())
    expect(readTrakListCopy(A, "kit", NOW)).toMatchObject({
      list: { traks: [{ id: "t-1", title: "Ship the rail" }], archived: 2 },
      pulls: [{ branch: "trak/a", at: NOW }],
      files: [["t-1", 3]],
      git: makeHostGit(),
    })
    expect(readTrakListCopy(B, "kit", NOW)).toBeUndefined()
  })

  it("is good up to 24 hours after the engine answered, and deleted past it", () => {
    save(A, "kit", NOW, copyOf())
    expect(titleAt(A, "kit", NOW + COPY_MS - 1)).toBe("Ship the rail")
    expect(titleAt(A, "kit", NOW + COPY_MS + 1)).toBeUndefined()
    expect(window.localStorage.getItem(KEY_A)).toBeNull()
  })

  it("counts the day from the answer, not from the writing", () => {
    save(A, "kit", NOW - COPY_MS - 1, copyOf())
    expect(titleAt(A, "kit")).toBeUndefined()
  })

  it("is not good when it is stamped later than now, and is deleted", () => {
    save(A, "kit", NOW + 1, copyOf())
    save(B, "kit", NOW + 1, copyOf())
    expect(titleAt(A, "kit")).toBeUndefined()
    expect(window.localStorage.getItem(KEY_A)).toBeNull()
    sweepTrakListCopies("kit", NOW)
    expect(Object.keys(window.localStorage)).toEqual([])
  })

  it("is not drawn for a different person, and is deleted", () => {
    save(A, "kit", NOW, copyOf())
    expect(titleAt(A, "sam")).toBeUndefined()
    expect(titleAt(A, "kit")).toBeUndefined()
  })

  it("draws nothing for an unknown person, and keeps the copy", () => {
    save(A, "kit", NOW, copyOf())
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
    save(A, "kit", NOW, copyOf())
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
    save(A, "kit", NOW, SECRETS)
    expect(window.localStorage.getItem(KEY_A)).not.toContain(SECRET)
    expect(readTrakListCopy(A, "kit", NOW)?.list.traks).toHaveLength(SECRETS.list.traks.length)
  })

  it("keeps a description the list draws: an untitled trak's, and a piece's", () => {
    const parent = { id: "t-1", step: 0, child: 0, depth: 1 }
    const traks = [
      makeTrak({ description: "untitled" }),
      makeTrak({ title: "Piece", description: "the engine", parent }),
    ]
    save(A, "kit", NOW, copyOf({ list: { traks, archived: 0 } }))
    const kept = readTrakListCopy(A, "kit", NOW)?.list.traks.map((t) => t.description)
    expect(kept).toEqual(["untitled", "the engine"])
  })

  it.each(FAILURES)("labels a failed row as the live list does: %s", (_, over) => {
    const state: TrakStateDto = { _tag: "Failed", kind: "worktree", error: "no", ...over }
    save(A, "kit", NOW, copyOf({ list: { traks: [makeTrak({ state })], archived: 0 } }))
    const kept = readTrakListCopy(A, "kit", NOW)?.list.traks[0]?.state
    expect(kept && trakLabel(kept, true)).toEqual(trakLabel(state, true))
  })

  it("empties why the forge could not be asked", () => {
    save(A, "kit", NOW, copyOf({ forge: { _tag: "ForgeUnavailable", why: SECRET } }))
    expect(readTrakListCopy(A, "kit", NOW)?.forge).toEqual({ _tag: "ForgeUnavailable", why: "" })
  })

  it("ignores a write that throws, and keeps the copy it had", () => {
    save(A, "kit", NOW, copyOf())
    broken("setItem")
    expect(() => {
      save(A, "kit", NOW + 1, copyOf({ agents: [] }))
    }).not.toThrow()
    expect(titleAt(A, "kit")).toBe("Ship the rail")
  })

  it("counts a storage that cannot be read as no copy", () => {
    save(A, "kit", NOW, copyOf())
    broken("getItem")
    expect(titleAt(A, "kit")).toBeUndefined()
  })
})

describe("deleting copies", () => {
  it("clears every project's copy, whoever's it is, and nothing else", () => {
    window.localStorage.setItem("/p/a/orkestra_push_dismissed", "1")
    save(A, "kit", NOW, copyOf())
    save(B, "sam", NOW, copyOf())
    save("/", "kit", NOW, copyOf())
    clearTrakListCopies()
    expect([titleAt(A, "kit"), titleAt(B, "sam"), titleAt("/", "kit")]).toEqual([
      undefined,
      undefined,
      undefined,
    ])
    expect(window.localStorage.getItem("/p/a/orkestra_push_dismissed")).toBe("1")
  })

  it("does not take back an answer from before the clearing, which an open frame still holds", () => {
    clearTrakListCopies()
    save(A, "kit", NOW - 1, copyOf())
    expect(titleAt(A, "kit")).toBeUndefined()
    save(A, "kit", NOW + 1, copyOf())
    expect(titleAt(A, "kit", NOW + 1)).toBe("Ship the rail")
  })

  it("leaves out goals from before the clearing when the list was answered after it", () => {
    clearTrakListCopies()
    vi.setSystemTime(NOW + 1)
    saveTrakListCopy(A, "kit", { list: NOW + 1, goals: NOW }, copyOf())
    const copy = readTrakListCopy(A, "kit", NOW + 1)
    expect(copy?.list.traks).toHaveLength(1)
    expect(copy?.goals).toBeUndefined()
  })

  it("forgets one project's copy and leaves the others", () => {
    save(A, "kit", NOW, copyOf())
    save(B, "kit", NOW, copyOf())
    forgetTrakListCopy(A)
    expect([titleAt(A, "kit"), titleAt(B, "kit")]).toEqual([undefined, "Ship the rail"])
  })

  it("sweeps the old, somebody else's, and those of projects not kept", () => {
    save(A, "kit", NOW, copyOf())
    save(B, "kit", NOW, copyOf())
    save("/p/old/", "kit", NOW - COPY_MS - 1, copyOf())
    save("/p/sam/", "sam", NOW, copyOf())
    sweepTrakListCopies("kit", NOW, new Set([A, "/p/old/", "/p/sam/"]))
    expect(Object.keys(window.localStorage)).toEqual([KEY_A])
  })
})
