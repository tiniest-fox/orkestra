/**
 * Tier 2 (`testing-tiers`): a trak somebody else owns, as the viewer's level draws it — each
 * gate live but read-only below drive, live and pressable at it, and the role chip in the
 * header with the card it opens.
 */

import { describe, expect, it } from "vitest"
import { fireEvent, screen, within } from "@testing-library/react"
import type { TrakAccessDto, TrakDetailDto } from "@orkestra/shared/dto/trak"
import {
  makeAgentReturned,
  makeComposerReturned,
  makeProposal,
  makeTrakCreated,
} from "../../fixtures"
import {
  accessIs,
  answers,
  detail,
  emptyList,
  filed,
  renderDetail,
  server,
  sharedAt,
} from "./TrakDetailPage.support"

/** The plan gate, with the composer's proposal the only thing that has run. */
const plan = (): TrakDetailDto =>
  detail({
    state: { _tag: "AwaitingProposal", gate: 3 },
    log: [
      makeTrakCreated({ description: "add a client" }),
      makeComposerReturned({
        sessionId: "s-plan",
        output: makeProposal({ title: "Plan the client" }),
      }),
    ],
  })

/** A step's question gate, with one question offering two options. */
const questions = (): TrakDetailDto =>
  detail({
    state: { _tag: "AwaitingHuman", gate: 3, step: 2, kind: "answers" },
    log: [
      makeTrakCreated({ description: "add a client" }),
      makeAgentReturned({
        step: 2,
        sessionId: "s-1",
        output: {
          type: "questions",
          questions: [
            {
              question: "Which port should it serve on?",
              options: [{ label: "3000" }, { label: "8080", description: "the old default" }],
            },
          ],
        },
      }),
    ],
  })

/** A step asking to run one command. */
const permission = (): TrakDetailDto =>
  detail({
    state: { _tag: "AwaitingHuman", gate: 3, step: 2, kind: "permission" },
    log: [
      makeTrakCreated({ description: "add a client" }),
      makeAgentReturned({
        step: 2,
        sessionId: "s-1",
        output: { type: "permission", command: "rm -rf dist", reason: "a stale build" },
      }),
    ],
  })

/** Each gate kind: the scene, what the foot says, the presses a driver gets, and a line only a live gate shows. */
const GATES = [
  {
    kind: "approve",
    scene: filed,
    to: "approve",
    presses: ["Approve"],
    shows: "what the drawer now does",
  },
  {
    kind: "plan",
    scene: plan,
    to: "approve the plan",
    presses: ["Approve"],
    shows: "Plan the client",
  },
  {
    kind: "questions",
    scene: questions,
    to: "answer",
    presses: [/^3000/, /^8080/],
    shows: "Which port should it serve on?",
  },
  {
    kind: "permission",
    scene: permission,
    to: "allow it",
    presses: ["Allow", "Refuse"],
    shows: "a stale build",
  },
] as const

const at = (scene: () => TrakDetailDto, access: TrakAccessDto): void => {
  server.use(emptyList, answers(scene()), accessIs(access))
  renderDetail()
}

describe.each(GATES)("the $kind gate", ({ scene, to, presses, shows }) => {
  it("draws a watcher the gate read-only, waiting on the owner", async () => {
    at(scene, sharedAt("watch"))

    const foot = await screen.findByText(`Waiting on @maya to ${to}`)
    expect(foot.textContent).toBe(`Waiting on @maya to ${to} — or @jun`)
    expect(screen.getByText(shows)).toBeDefined()
    for (const name of [...presses, "Send answers"])
      expect(screen.queryByRole("button", { name })).toBeNull()
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(screen.queryByText(/Never answered|not answered/)).toBeNull()
  })

  it("draws an ask holder the same read-only gate", async () => {
    at(scene, sharedAt("ask"))

    expect(await screen.findByText(`Waiting on @maya to ${to}`)).toBeDefined()
    for (const name of presses) expect(screen.queryByRole("button", { name })).toBeNull()
    expect(screen.queryByText(/Never answered|not answered/)).toBeNull()
  })

  it("draws a driver the live gate, with no waiting foot", async () => {
    at(scene, sharedAt("drive"))

    await screen.findByRole("button", { name: presses[0] })
    for (const name of presses) expect(screen.getByRole("button", { name })).toBeDefined()
    expect(screen.queryByText(/Waiting on @/)).toBeNull()
  })
})

describe("the role chip", () => {
  it.each([
    ["watch", "Watcher", "Read the trak."],
    ["ask", "Can ask", "Read, and chat with the agent."],
    ["drive", "Driver", "Approve, answer, stop and merge."],
  ] as const)("names a %s viewer's role and opens what it allows", async (level, noun, allows) => {
    at(filed, sharedAt(level))

    fireEvent.click(await screen.findByRole("button", { name: `Your role: ${noun}` }))
    const card = within(screen.getByRole("dialog", { name: "Your role" }))
    expect(card.getByText(noun)).toBeDefined()
    expect(card.getByText(allows)).toBeDefined()
    expect(card.getByText("Only @maya can change your role.")).toBeDefined()
  })

  it("draws no chip for the owner", async () => {
    at(filed, sharedAt("owner"))

    expect(await screen.findByRole("button", { name: "Who is in" })).toBeDefined()
    expect(screen.queryByRole("button", { name: /^Your role/ })).toBeNull()
  })
})

describe("the metadata row", () => {
  it("names whose trak it is for a watcher", async () => {
    at(filed, sharedAt("watch"))

    const whose = await screen.findByText("@maya", { selector: "span.text-fg" })
    expect(whose.parentElement?.textContent).toBe("@maya’s")
    expect(screen.queryByText(/you watch|you ask/i)).toBeNull()
  })

  it("names nobody for the owner", async () => {
    at(filed, sharedAt("owner"))

    await screen.findByRole("button", { name: "Who is in" })
    expect(screen.queryByText("’s", { exact: false })).toBeNull()
  })
})
