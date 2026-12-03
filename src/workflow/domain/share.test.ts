import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { chatWith } from "./decide.js"
import { Event, Events } from "./event.js"
import { Actions } from "./human-action.js"
import { replayHistory } from "./replay.js"
import { COMPOSER, TrakId, UserId } from "./trak.js"
import { voicesView } from "./voices.js"

const id = TrakId.make("t")
const ALICE = UserId.make("gh:1")
const BOB = UserId.make("gh:2")
const CAROL = UserId.make("gh:3")
const born = Events.trakCreated("d", undefined, "manual", false, ALICE)

describe("a trak's shares, on replay", () => {
  it("keep the last level per user, and none takes the user out", () => {
    const trak = replayHistory(id, [
      born,
      Events.shareChanged(BOB, "watch"),
      Events.shareChanged(CAROL, "ask"),
      Events.shareChanged(BOB, "ask"),
      Events.shareChanged(BOB, "drive"),
      Events.shareChanged(CAROL, "none"),
    ])
    expect([...trak.shares]).toEqual([[BOB, "drive"]])
  })

  it("leave the trak shared once anyone was let in, even after everyone is taken out", () => {
    expect(replayHistory(id, [born]).shared).toBe(false)
    const emptied = replayHistory(id, [
      born,
      Events.shareChanged(BOB, "watch"),
      Events.shareChanged(BOB, "none"),
    ])
    expect(emptied.shares.size).toBe(0)
    expect(emptied.shared).toBe(true)
    // Taking out someone who was never in shares nothing.
    expect(replayHistory(id, [born, Events.shareChanged(BOB, "none")]).shared).toBe(false)
  })

  it("move nothing about where the trak stands", () => {
    const before = replayHistory(id, [born])
    const after = replayHistory(id, [born, Events.shareChanged(BOB, "drive")])
    expect(after.state).toEqual(before.state)
  })

  it("read back the same through the log's own encoding — what a restart replays", () => {
    const log = [born, Events.shareChanged(BOB, "ask"), Events.shareChanged(CAROL, "watch")]
    const written: unknown = JSON.parse(JSON.stringify(log.map((e) => Schema.encodeSync(Event)(e))))
    const read = Schema.decodeUnknownSync(Schema.Array(Event))(written)
    expect([...replayHistory(id, read).shares]).toEqual([...replayHistory(id, log).shares])
  })
})

describe("`by`, on the events a person's press writes", () => {
  it("rides HumanActed and MessageWaiting, and reaches the waiting message", () => {
    const acted = Events.humanActed(0, Actions.approve(), undefined, undefined, BOB)
    expect(acted).toMatchObject({ _tag: "HumanActed", by: BOB })
    const trak = replayHistory(id, [born, Events.messageWaiting("m1", "hi", undefined, BOB)])
    expect(trak.messages[0]?.by).toBe(BOB)
  })

  it("is absent from a log written before it existed, which still reads", () => {
    const old = Schema.decodeUnknownSync(Event)({
      _tag: "HumanActed",
      step: 0,
      action: { _tag: "Chat", message: "hi" },
    })
    expect(old).not.toHaveProperty("by")
    const waiting = Schema.decodeUnknownSync(Event)({
      _tag: "MessageWaiting",
      id: "m",
      message: "x",
    })
    expect(waiting).not.toHaveProperty("by")
  })

  it("names each writer of a chat that joins waiting messages, where any was named", () => {
    const trak = replayHistory(id, [born, Events.messageWaiting("m1", "first", undefined, BOB)])
    expect(chatWith(trak, "second", [], ALICE)).toMatchObject({
      message: "first\n\nsecond",
      voices: [
        { message: "first", by: BOB },
        { message: "second", by: ALICE },
      ],
    })
    // With nobody named, the chat is what it always was.
    const unnamed = replayHistory(id, [born, Events.messageWaiting("m1", "first")])
    expect(chatWith(unnamed, "second")).not.toHaveProperty("voices")
  })

  it("marks a goal's composer as the writer, which the prompt names nobody for", () => {
    const sent = Events.messageWaiting("m1", "from the goal", undefined, COMPOSER)
    expect(sent).toMatchObject({ composer: true })
    expect(sent).not.toHaveProperty("by")
    const trak = replayHistory(id, [born, sent])
    const chat = chatWith(trak, "mine", [], BOB)
    expect(chat).toMatchObject({
      voices: [
        { message: "from the goal", composer: true },
        { message: "mine", by: BOB },
      ],
    })
    const voices = chat._tag === "Chat" ? chat.voices : undefined
    const speakers = { owner: ALICE, logins: new Map([[BOB, "bob"]]) }
    expect(voicesView(chat._tag === "Chat" ? chat.message : "", voices, speakers)).toEqual([
      { login: undefined, said: "from the goal", gap: false },
      { login: "bob", said: "mine", gap: true },
    ])
  })
})
