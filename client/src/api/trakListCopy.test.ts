/**
 * The remembered trak lists against a real `localStorage`: how old a copy may be, whose it
 * is, what each deletion reaches, and that a storage or a copy that fails is only no copy.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  makeGoal,
  makeHostedProcess,
  makeHostGit,
  makeListing,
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
  it("holds no transcript, no output and no chat", () => {
    const secret = "do-not-keep"
    saveTrakListCopy(
      A,
      "kit",
      NOW,
      copyOf({
        list: {
          traks: [
            makeTrak({ running: true, activity: [makeText({ text: secret })], envelope: secret }),
            makeTrak({
              state: {
                _tag: "Failed",
                kind: "worktree",
                error: "setup failed",
                setup: secret,
                runner: { kind: "failed", said: "", file: "", verb: "", stderr: secret },
              },
            }),
          ],
          archived: 0,
        },
        goals: { goals: [makeGoal({ messages: [{ id: "m", message: secret }] })] },
        processes: [makeHostedProcess({ log: secret })],
      }),
    )
    expect(window.localStorage.getItem(KEY_A)).not.toContain(secret)
    expect(readTrakListCopy(A, "kit", NOW)?.list.traks).toHaveLength(2)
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

  it("does not take back an answer from before the clearing, which an open frame still holds", () => {
    clearTrakListCopies()
    saveTrakListCopy(A, "kit", NOW - 1, copyOf())
    expect(titleAt(A, "kit")).toBeUndefined()
    saveTrakListCopy(A, "kit", NOW + 1, copyOf())
    expect(titleAt(A, "kit")).toBe("Ship the rail")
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
