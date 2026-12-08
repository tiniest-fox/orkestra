import { describe, expect, it } from "vitest"
import type { CallMark, HookedCall } from "../types/call-window.js"
import { attributeCall } from "./call-windows.js"

const call = (id: string, over: Partial<HookedCall> = {}): HookedCall => ({
  call: id,
  shell: true,
  background: false,
  change: undefined,
  ...over,
})

const before = (id: string, tree = `${id}0`, over = {}): CallMark => ({
  at: "before",
  call: call(id, over),
  tree,
})
const after = (id: string, tree = `${id}1`, over = {}): CallMark => ({
  at: "after",
  call: call(id, over),
  tree,
})

const opened = (id: string): CallMark => ({ at: "opened", call: call(id), tree: undefined })

const NONE: ReadonlyMap<string, number> = new Map()

describe("attributeCall", () => {
  it("gives a call that ran alone its own pair of snapshots", () => {
    const marks = [before("a"), after("a"), before("b"), after("b")]
    expect(attributeCall(marks, NONE, "b")).toEqual({
      hooked: undefined,
      own: { from: "b0", to: "b1" },
      overlapped: false,
      shared: undefined,
    })
  })

  it("says nothing of a call no hook ran for", () => {
    expect(attributeCall([before("a"), after("a")], NONE, "z")).toBeUndefined()
  })

  it("gives overlapping calls no pair, and their set one span from the first snapshot to the last", () => {
    // a ┬──────┐
    // b │  ┌───┼──┐      c starts after a ends, but inside b, so all three are one set.
    // c │  │   │ ┌┼──┐
    const marks = [before("a"), before("b"), after("a"), before("c"), after("b"), after("c")]
    for (const id of ["a", "b", "c"]) {
      expect(attributeCall(marks, NONE, id)).toEqual({
        hooked: undefined,
        own: undefined,
        overlapped: true,
        shared: { from: "a0", to: "c1", key: 0 },
      })
    }
  })

  it("opens a window when its hook starts, so a call that ends during its scan overlaps it", () => {
    // b's hook opens, then a writes and ends while b's scan still runs, then b's tree lands.
    const marks = [opened("a"), before("a"), opened("b"), after("a"), before("b"), after("b")]
    const each = ["a", "b"].map((id) => attributeCall(marks, NONE, id))
    // Neither call gets a tail, and both carry the one set, by one key: the harness counts
    // a key once, so the run holds a's lines once.
    for (const found of each) {
      expect(found).toEqual({
        hooked: undefined,
        own: undefined,
        overlapped: true,
        shared: { from: "a0", to: "b1", key: 0 },
      })
    }
  })

  it("spans a set from the first snapshot logged, which no call in it had written to yet", () => {
    // b opened first, but its tree was logged after a wrote, so it may hold a's lines.
    const marks = [opened("b"), opened("a"), before("a"), after("a"), before("b"), after("b")]
    expect(attributeCall(marks, NONE, "b")?.shared).toEqual({ from: "a0", to: "b1", key: 0 })
  })

  it("leaves the set's span out until every call in it has ended", () => {
    const marks = [before("a"), before("b"), after("a")]
    expect(attributeCall(marks, NONE, "a")).toMatchObject({ overlapped: true, shared: undefined })
  })

  it("ends a call with no after-hook where its outcome was read, so a later call does not overlap it", () => {
    const marks = [before("a"), before("b"), after("b")]
    // a failed: no after-hook ran, and its outcome was read once the log held one line.
    expect(attributeCall(marks, new Map([["a", 1]]), "b")).toMatchObject({
      overlapped: false,
      own: { from: "b0", to: "b1" },
    })
  })

  it("keeps an edit's own count from its hook, alone and overlapped alike", () => {
    const change = { added: 1, removed: 1, files: 1 }
    const edit = { shell: false, change }
    expect(attributeCall([before("e"), after("e", "e1", edit)], NONE, "e")).toMatchObject({
      hooked: change,
      overlapped: false,
    })
    const marks = [before("e"), before("s"), after("e", "e1", edit), after("s")]
    expect(attributeCall(marks, NONE, "e")).toMatchObject({ hooked: change, overlapped: true })
  })

  it("gives a background command no pair, since it goes on writing after it answers", () => {
    const bg = { background: true }
    expect(attributeCall([before("a", "a0", bg), after("a")], NONE, "a")).toMatchObject({
      own: undefined,
      overlapped: false,
    })
  })

  it("gives no pair where a snapshot could not be taken", () => {
    expect(
      attributeCall([{ ...before("a"), tree: undefined }, after("a")], NONE, "a"),
    ).toMatchObject({
      own: undefined,
    })
  })
})
