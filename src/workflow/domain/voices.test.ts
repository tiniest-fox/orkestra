// Tier-1: the line a delivered message leaves on the transcript — the person's words, not
// the framing the CLI was handed, and who wrote them once the root has been shared.

import { describe, expect, it } from "vitest"
import { COMPOSER, UserId, type WaitingMessage } from "./trak.js"
import { saidAsWritten, type Speakers } from "./voices.js"

const ALICE = UserId.make("gh:1")
const BOB = UserId.make("gh:2")

/** A root shared by Alice, whose host answers each login. */
const shared: Speakers = {
  owner: ALICE,
  logins: new Map([
    [ALICE, "alice"],
    [BOB, "bob"],
  ]),
}

const waiting = (over: Partial<WaitingMessage> = {}): WaitingMessage => ({
  id: "k-1",
  message: "and I don't want to scroll",
  attachments: [],
  ...over,
})

describe("saidAsWritten", () => {
  it("keeps the sender's words, without the login the CLI was handed, and names the sender", () => {
    expect(saidAsWritten(waiting({ by: BOB }), shared)).toStrictEqual({
      _tag: "Said",
      text: "and I don't want to scroll",
      by: BOB,
    })
  })

  it("names the owner where the message names nobody, as the prompt does", () => {
    expect(saidAsWritten(waiting(), shared)).toMatchObject({ by: ALICE })
  })

  it("names no person for a goal's composer", () => {
    const line = saidAsWritten(waiting(COMPOSER), shared)
    expect(line).toMatchObject({ composer: true })
    expect(line).not.toHaveProperty("by")
  })

  it("names nobody on a root never shared", () => {
    expect(saidAsWritten(waiting({ by: BOB }), undefined)).toStrictEqual({
      _tag: "Said",
      text: "and I don't want to scroll",
    })
  })

  it("carries the files sent with it as attachments rather than as a list in the words", () => {
    const file = { name: "a.png", type: "image/png", size: 3, path: ".orkestra/.attachments/a.png" }
    expect(saidAsWritten(waiting({ attachments: [file] }), undefined)).toStrictEqual({
      _tag: "Said",
      text: "and I don't want to scroll",
      attachments: [file],
    })
  })
})
