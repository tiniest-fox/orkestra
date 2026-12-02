// Tier 1: which doors a host's answers turn off, from the two lists as they stand.

import { describe, expect, it } from "vitest"
import { makeAgent, makeModels } from "../fixtures"
import type { StartBlock } from "../slots"
import { startDoors } from "./useStartDoors"

const BLOCK: StartBlock = { sentence: "No.", action: { label: "Fix", href: "https://h.example" } }
const claudeOff = { claude: BLOCK, codex: undefined }
const claudeOnly = makeModels({ default: "opus", allowed: ["opus", "sonnet"] })

describe("the doors to a new trak", () => {
  it("are all on with nothing blocked", () => {
    const doors = startDoors([makeAgent()], claudeOnly, { claude: undefined, codex: undefined })
    expect(doors.trak).toEqual({ known: true, off: undefined })
    expect(doors.chat).toEqual({ known: true, off: undefined })
  })

  it("are off where every choice runs on a blocked CLI, a bare name counting as claude", () => {
    const doors = startDoors([makeAgent({ model: "sonnet" })], claudeOnly, claudeOff)
    expect(doors.trak.off).toBe(BLOCK)
    expect(doors.chat.off).toBe(BLOCK)
  })

  it("stay on while one choice runs on codex", () => {
    const doors = startDoors(
      [makeAgent(), makeAgent({ name: "port", model: "codex/gpt-5.6-sol" })],
      makeModels(),
      claudeOff,
    )
    expect(doors.trak.off).toBeUndefined()
    expect(doors.chat.off).toBeUndefined()
    expect(doors.blockOf("opus")).toBe(BLOCK)
    expect(doors.blockOf("codex/gpt-5.6-sol")).toBeUndefined()
  })

  it("count only agents a person may start with", () => {
    const hidden = makeAgent({ name: "port", model: "codex/gpt-5.6-sol", start: false })
    expect(startDoors([makeAgent(), hidden], claudeOnly, claudeOff).trak.off).toBe(BLOCK)
  })

  it("stay on, and unknown, while a list is out", () => {
    const doors = startDoors(undefined, undefined, claudeOff)
    expect(doors.trak).toEqual({ known: false, off: undefined })
    expect(doors.chat).toEqual({ known: false, off: undefined })
    expect(startDoors(undefined, claudeOnly, claudeOff).trak.known).toBe(false)
  })

  it("never block a CLI no slot is asked about", () => {
    const doors = startDoors([], makeModels({ default: "gemini/pro", allowed: [] }), claudeOff)
    expect(doors.chat.off).toBeUndefined()
    expect(doors.trak.off).toBeUndefined()
  })
})
