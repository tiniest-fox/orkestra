// Asserts against the real templates, read off disk, for prompt.test.ts's reason: what is
// worth protecting is that the composer is actually shown what people said to the steps.

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { SessionId } from "../../agent/types/session.js"
import { TEMPLATE_NAMES, type Templates } from "../../prompts/index.js"
import { BranchName, CommitSha, WorktreePath } from "../../vcs/index.js"
import { dialogueSince } from "./dialogue.js"
import { type Event, Events } from "./event.js"
import { Actions } from "./human-action.js"
import { artifact } from "./outputs/artifact.js"
import { message } from "./outputs/message.js"
import { proposal } from "./outputs/proposal.js"
import { askPlainly } from "./outputs/questions.js"
import { buildComposerPrompt, buildConversePrompt } from "./prompt.js"
import { replayHistory } from "./replay.js"
import { TrakId } from "./trak.js"
import { Triggers } from "./trigger.js"

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "prompts", "templates")
const templates: Templates = new Map(
  TEMPLATE_NAMES.map((n) => [n, readFileSync(join(DIR, `${n}.md`), "utf8")]),
)

const id = TrakId.make("t1")
const sid = SessionId.make("00000000-0000-4000-8000-000000000000")
const plan = proposal("Parse faster", [
  { agent: "build", instruction: "make the parser faster" },
  { agent: "review", instruction: "read it" },
])

/** Up to step 1 at its approval gate, with nothing said to any step yet. */
const planned: readonly Event[] = [
  Events.trakCreated("make parsing faster"),
  Events.worktreeReady({
    path: WorktreePath.make("/tmp/wt"),
    branch: BranchName.make("trak/t1"),
    base: CommitSha.make("base000"),
  }),
  Events.composerReturned(sid, plan),
  Events.humanActed(0, Actions.approve()),
  Events.conditionsMet(1, []),
]

/** A person talks with step 1 at two of its gates, and sends step 2 a message mid-turn. */
const talked: readonly Event[] = [
  ...planned,
  Events.agentReturned(1, sid, askPlainly("Which file holds the hot loop?")),
  Events.humanActed(1, Actions.answer(["lexer.ts"], "keep the API as it is")),
  Events.agentReturned(1, sid, artifact({ Summary: "SECRET-DOCUMENT-BODY" })),
  Events.checksPassed(1, []),
  Events.humanActed(1, Actions.chat("why not cache the tokens?")),
  Events.agentReturned(1, sid, message("caching costs more memory than it saves here")),
  Events.humanActed(1, Actions.approve()),
  Events.workCommitted(undefined, 1),
  Events.effectsRan(1, []),
  Events.conditionsMet(2, []),
  Events.messageWaiting("m1", "check the docs too"),
  Events.messageDelivered("m1"),
]

describe("dialogueSince — what people said to the steps", () => {
  it("collects each step's chats, answers beside the questions, and prose replies", () => {
    const steps = dialogueSince(id, talked)
    expect(steps.map((s) => s.name)).toEqual(["1-build", "2-review"])
    expect(steps[0]?.said).toEqual([
      { by: "step", text: "Which file holds the hot loop?" },
      { by: "person", text: "lexer.ts" },
      { by: "person", text: "keep the API as it is" },
      { by: "person", text: "why not cache the tokens?" },
      { by: "step", text: "caching costs more memory than it saves here" },
    ])
    expect(steps[1]?.said).toEqual([{ by: "person", text: "check the docs too" }])
  })

  it("starts again after the composer's last turn", () => {
    const after = [
      ...talked,
      Events.composerConversed(sid, [], undefined, undefined, "noted"),
      Events.messageWaiting("m2", "and the changelog"),
      Events.messageDelivered("m2"),
    ]
    expect(dialogueSince(id, after)).toEqual([
      { step: 2, name: "2-review", said: [{ by: "person", text: "and the changelog" }] },
    ])
  })

  it("leaves out a prose reply with no words in it, which a log may already hold", () => {
    const empty = [
      ...planned,
      Events.agentReturned(1, sid, artifact({ Summary: "cached the tokens" })),
      Events.checksPassed(1, []),
      Events.humanActed(1, Actions.chat("why not cache the tokens?")),
      Events.agentReturned(1, sid, message("")),
      Events.agentReturned(1, sid, message(" \n")),
    ]
    expect(dialogueSince(id, empty)).toEqual([
      { step: 1, name: "1-build", said: [{ by: "person", text: "why not cache the tokens?" }] },
    ])
  })

  it("leaves out a chat at the composer's own gate", () => {
    const atPlanGate = [
      ...planned.slice(0, 3),
      Events.humanActed(0, Actions.chat("why two steps?")),
    ]
    expect(dialogueSince(id, atPlanGate)).toEqual([])
  })
})

describe("the composer's prompts carry the dialogue", () => {
  const trak = replayHistory(id, talked)
  const dialogue = dialogueSince(id, talked)

  it("shows a reconsult the words and no document or tool call", () => {
    const p = buildComposerPrompt(templates, {
      description: trak.description,
      trak,
      agentIndex: "- build: does work",
      composition: "Keep it lean.",
      trigger: Triggers.reconsulted(),
      now: 0,
      deployed: false,
      stopped: [],
      resumed: true,
      dialogue,
    })
    expect(p).toContain("## What was said to the steps")
    expect(p).toContain("### `1-build`")
    expect(p).toContain("**The step:** Which file holds the hot loop?")
    expect(p).toContain("**The person:** lexer.ts")
    expect(p).toContain("**The person:** why not cache the tokens?")
    expect(p).toContain("**The step:** caching costs more memory than it saves here")
    expect(p).toContain("**The person:** check the docs too")
    expect(p).not.toContain("SECRET-DOCUMENT-BODY")
  })

  it("shows a conversation turn the same words", () => {
    const p = buildConversePrompt(templates, {
      trak,
      agentIndex: "- build: does work",
      composition: "Keep it lean.",
      fresh: false,
      running: 2,
      canHandOff: true,
      dialogue,
    })
    expect(p).toContain("**The person:** why not cache the tokens?")
  })

  it("renders nothing where nobody talked with a step", () => {
    const quiet = replayHistory(id, planned)
    const p = buildComposerPrompt(templates, {
      description: quiet.description,
      trak: quiet,
      agentIndex: "- build: does work",
      composition: "Keep it lean.",
      trigger: Triggers.initial(),
      now: 0,
      deployed: false,
      stopped: [],
      dialogue: dialogueSince(id, planned),
    })
    expect(p).not.toContain("What was said to the steps")
  })
})
