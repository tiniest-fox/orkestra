import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { EventDto, TrakDetailDto } from "../../../api/types"
import {
  makeAgentReturned,
  makeAgentStep,
  makeCheckFailed,
  makeComposeEntry,
  makeComposerAsked,
  makeComposerReturned,
  makeDetail,
  makeHandOffProposal,
  makeHandOffProposed,
  makeHumanActed,
  makeMidStepPlan,
  makeMidStepProposed,
  makePlan,
  makeProposal,
  makeSession,
  makeSpawned,
  makeTool,
  makeTrakCreated,
  makeTurnFailed,
} from "../../../fixtures"
import { familyBands } from "../family/family"
import ComposeTab from "./ComposeTab"
import type { ComposeActs } from "./TalkView"

afterEach(cleanup)

const log: readonly EventDto[] = [
  makeTrakCreated({ description: "export a transcript" }),
  makeComposerReturned({
    sessionId: "s-plan",
    output: {
      type: "proposal",
      title: "Export a transcript",
      steps: [makeAgentStep({ agent: "build", instruction: "do the thing" })],
    },
  }),
  makeAgentReturned({
    step: 1,
    sessionId: "s-1",
    output: { type: "artifact", sections: { Summary: "the export works" } },
  }),
]

const plan = makePlan({
  title: "Export a transcript",
  steps: [
    makeComposeEntry(),
    makeAgentStep({ agent: "build", instruction: "do the thing" }),
    makeAgentStep({ agent: "review", instruction: "check it" }),
  ],
})

const transcript = [
  makeSpawned({ pid: 1, position: "composer" }),
  makeSession({ id: "s-plan", position: "composer" }),
  makeSpawned({ pid: 2, position: 1 }),
  makeSession({ id: "s-1", position: 1 }),
  makeSpawned({ pid: 3, position: 2 }),
  makeSession({ id: "s-2", position: 2 }),
  makeTool({ name: "Read", kind: "Read", position: 2 }),
]

const drawn = (
  state: TrakDetailDto["state"],
  {
    more = [],
    failure,
    detail = {},
    acts,
  }: {
    readonly more?: readonly EventDto[]
    readonly failure?: ReactNode
    readonly detail?: Partial<TrakDetailDto>
    readonly acts?: ComposeActs
  } = {},
) => {
  const onPick = vi.fn<(key: string) => void>()
  const trak = makeDetail({
    id: "t-1",
    state,
    plan,
    log: [...log, ...more],
    transcript: [...transcript],
    ...detail,
  })
  render(
    <ComposeTab
      trak={trak}
      acts={acts}
      bands={familyBands(trak, new Map(), [], 0)}
      gate={{
        actions: <button type="button">Approve</button>,
        answering: undefined,
        planning: undefined,
        cancelling: undefined,
      }}
      agents={[]}
      handOffBase={undefined}
      notice={failure}
      onPick={onPick}
    />,
  )
  return onPick
}

describe("ComposeTab", () => {
  it("draws the running position as an open card with its newest activity, marked current", () => {
    drawn({ _tag: "AgentWorking", step: 2 }, { detail: { custody: { holder: { since: 1 } } } })
    const card = screen.getByRole("article", { name: "review" })
    expect(card.getAttribute("aria-current")).toBe("step")
    expect(within(card).getByRole("list", { name: "Newest activity" }).textContent).toContain(
      "Read",
    )
  })

  it("draws a finished position as one line and a planned one as a line with its title alone", () => {
    drawn({ _tag: "AgentWorking", step: 1 })
    expect(screen.queryByRole("article", { name: "review" })).toBeNull()
    expect(screen.getByText("check it").parentElement?.textContent).toBe("2-reviewcheck it")
    cleanup()
    const onPick = drawn({ _tag: "AgentWorking", step: 2 })
    expect(screen.queryByRole("article", { name: "build" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /^1-build/ }))
    expect(onPick.mock.calls).toEqual([["step:1"]])
  })

  it("folds what a position filed once it is settled, and opens it on a press", () => {
    drawn({ _tag: "AgentWorking", step: 2 })
    const fold = screen.getByRole("button", {
      name: "Filed its document · Summary",
    })
    expect(screen.queryByText("the export works")).toBeNull()
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull()
    fireEvent.click(fold)
    expect(screen.getByText("the export works")).toBeTruthy()
  })

  it("leaves the document open with the gate's presses while its position is at the gate", () => {
    drawn({ _tag: "AwaitingHuman", step: 1, kind: "approval" })
    const card = screen.getByRole("article", { name: "build" })
    expect(within(card).getByText("the export works")).toBeTruthy()
    expect(within(card).getByRole("button", { name: "Approve" })).toBeTruthy()
    // The document's toolbar pins under the card's own head, never over it: the card hands
    // its head's height down to the box the document sits in.
    const toolbar = within(card).getByRole("button", { name: "Approve" }).closest("section")
    expect(toolbar?.closest<HTMLElement>("[style]")?.style.getPropertyValue("--pin-top")).toMatch(
      /^\d+px$/,
    )
  })

  it("draws a failed check's gate face on the document it judged", () => {
    drawn(
      { _tag: "AwaitingHuman", step: 1, kind: "checks" },
      {
        more: [
          makeCheckFailed({
            step: 1,
            name: "verify",
            output: "expected 3 rows, got 2",
          }),
        ],
      },
    )
    expect(screen.getByText(/verify failed/)).toBeTruthy()
    expect(screen.getByText(/expected 3 rows, got 2/)).toBeTruthy()
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy()
  })
})

describe("ComposeTab cards at a stop or a start", () => {
  it("puts the stopped notice inside the card of the position the trak stopped at", () => {
    drawn(
      { _tag: "Failed", error: "claude exited 1", kind: "agent" },
      {
        more: [makeTurnFailed({ step: 1, sessionId: "s-1" })],
        failure: <p>The agent gave up</p>,
      },
    )
    const card = screen.getByRole("article", { name: "build" })
    expect(within(card).getByText("The agent gave up")).toBeTruthy()
    expect(screen.getAllByText("The agent gave up")).toHaveLength(1)
  })

  it("draws a stopped turn as a still card holding the stopped notice", () => {
    drawn({ _tag: "AgentWorking", step: 2 }, { failure: <p>Nothing is carrying this trak</p> })
    const card = screen.getByRole("article", { name: "review" })
    expect(within(card).getByText("Nothing is carrying this trak")).toBeTruthy()
    // No clock counting up on a turn nothing is driving.
    expect(within(card).queryByText("Starting the turn…")).toBeNull()
  })

  it("shows the step tab's setting-up line in a running card whose turn has not written", () => {
    drawn(
      { _tag: "AgentWorking", step: 2 },
      {
        detail: {
          custody: { holder: { since: 1 } },
          transcript: transcript.filter((e) => e._tag !== "Tool"),
          preparing: { _tag: "Checkout" },
        },
      },
    )
    const card = screen.getByRole("article", { name: "review" })
    expect(within(card).getByRole("status").textContent).toContain("Making a local worktree")
  })

  it("puts the engine's block inside the card of a position it is working at", () => {
    drawn(
      { _tag: "AgentWorking", step: 2 },
      {
        detail: { custody: { holder: { since: 1 } }, transcript: [] },
        failure: <p>Copying the files the turn reads</p>,
      },
    )
    const card = screen.getByRole("article", { name: "review" })
    expect(within(card).getByText("Copying the files the turn reads")).toBeTruthy()
    // The block says what is happening, so the card adds no line of its own.
    expect(within(card).queryByText("Starting the turn…")).toBeNull()
  })

  it("says a live turn with nothing written yet is starting, never an empty card", () => {
    drawn(
      { _tag: "AgentWorking", step: 2 },
      { detail: { custody: { holder: { since: 1 } }, transcript: [] } },
    )
    const card = screen.getByRole("article", { name: "review" })
    expect(within(card).getByText("Starting the turn…")).toBeTruthy()
  })
})

describe("ComposeTab card contents", () => {
  it("draws the talk said beside the running position after its card, never inside it", () => {
    drawn(
      { _tag: "AgentWorking", step: 2 },
      {
        more: [
          makeComposerAsked({
            id: "m-1",
            message: "what about the offline case?",
          }),
        ],
      },
    )
    const card = screen.getByRole("article", { name: "review" })
    expect(within(card).queryByText("what about the offline case?")).toBeNull()
    const rows = [...screen.getByRole("list", { name: "Compose thread" }).children]
    const at = rows.findIndex((li) => li.contains(card))
    expect(rows[at + 1]?.textContent).toContain("what about the offline case?")
  })

  it("leads each card with the composer's label, and the instruction's first line without one", () => {
    drawn(
      { _tag: "AgentWorking", step: 2 },
      {
        detail: {
          plan: makePlan({
            title: "Export a transcript",
            steps: [
              makeComposeEntry(),
              makeAgentStep({
                agent: "build",
                label: "Build the export",
                instruction: "do it",
              }),
              makeAgentStep({
                agent: "review",
                instruction: "check it\nand then some",
              }),
            ],
          }),
        },
      },
    )
    expect(screen.getByRole("button", { name: /^1-build/ }).textContent).toContain(
      "Build the export",
    )
    expect(screen.getByRole("button", { name: /^2-review/ }).textContent).toBe("2-reviewcheck it")
  })

  it("draws a position nothing has reached as a line that cannot be pressed", () => {
    const onPick = drawn({ _tag: "AgentWorking", step: 1 })
    // A step is a subagent a person opens once it has run: before that it is drawn, and
    // there is nothing to press.
    expect(screen.queryByRole("button", { name: /^2-review/ })).toBeNull()
    fireEvent.click(screen.getByText("check it"))
    expect(onPick).not.toHaveBeenCalled()
  })

  it("opens with the person's words, whether an agent or the orchestrator took them", () => {
    drawn(
      { _tag: "AgentWorking", step: 1 },
      {
        detail: {
          log: [
            makeTrakCreated({
              description: "Draw the door",
              plan: makeProposal(),
            }),
          ],
        },
      },
    )
    const thread = screen.getByRole("list", { name: "Compose thread" })
    expect(within(thread).getAllByRole("listitem")[0]?.textContent).toContain("Draw the door")
    cleanup()
    drawn({ _tag: "AgentWorking", step: 1 })
    const opened = within(screen.getByRole("list", { name: "Compose thread" })).getAllByRole(
      "listitem",
    )[0]
    expect(opened?.textContent).toContain("export a transcript")
  })

  it("opens a position on its own tab when its row is pressed", () => {
    const onPick = drawn({ _tag: "AgentWorking", step: 2 })
    fireEvent.click(screen.getAllByRole("button", { name: /review/ })[0] ?? document.body)
    expect(onPick).toHaveBeenCalledTimes(1)
  })
})

const acts = (): {
  readonly acts: ComposeActs
  readonly approve: ReturnType<typeof vi.fn<(plan: string) => void>>
  readonly open: ReturnType<typeof vi.fn<(id: string) => void>>
  readonly keep: ReturnType<typeof vi.fn<(id: string) => void>>
} => {
  const approve = vi.fn<(plan: string) => void>()
  const open = vi.fn<(id: string) => void>()
  const keep = vi.fn<(id: string) => void>()
  const approval = {
    approve,
    isPending: false,
    disabled: false,
    said: undefined,
  }
  const deciding = {
    open,
    keep,
    isPending: false,
    disabled: false,
    said: undefined,
  }
  return { acts: { approval, deciding }, approve, open, keep }
}

const waiting = makeMidStepPlan({
  id: "p-1",
  step: 2,
  running: { fate: "interrupt", message: "add the leak check" },
})

describe("ComposeTab talk with the composer", () => {
  it("opens a plan proposed beside the running step, with its fate first and Approve", () => {
    const pressed = acts()
    drawn(
      { _tag: "AgentWorking", step: 2 },
      {
        more: [makeMidStepProposed({ id: "p-1", step: 2 })],
        detail: { midStep: [waiting] },
        acts: pressed.acts,
      },
    )
    const entry = screen.getByRole("listitem", {
      name: "review · running now",
    })
    expect(within(entry).getByText("Running now · reads this at its next tool call")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Approve" }))
    // The id of the plan drawn, so a newer plan or the step's gate is refused, not approved.
    expect(pressed.approve.mock.calls).toEqual([["p-1"]])
  })

  it("folds a plan whose step finished first to what it waits on, with no press", () => {
    const pressed = acts()
    drawn(
      { _tag: "AwaitingHuman", step: 1, kind: "approval" },
      {
        more: [makeMidStepProposed({ id: "p-1", step: 1 })],
        detail: { midStep: [{ ...waiting, step: 1 }] },
        acts: pressed.acts,
      },
    )
    expect(
      screen.getByRole("button", {
        name: "Plan waiting on build · back to the orchestrator with its document when you approve",
      }),
    ).toBeTruthy()
    // The one Approve is the step's own gate, the document's.
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1)
  })

  it("opens a proposed hand-off only on Open, and hands it back on Keep", () => {
    const pressed = acts()
    drawn(
      { _tag: "AgentWorking", step: 2 },
      {
        more: [makeHandOffProposed({ id: "h-1" })],
        detail: { handOffProposals: [makeHandOffProposal({ id: "h-1" })] },
        acts: pressed.acts,
      },
    )
    fireEvent.click(screen.getByRole("button", { name: "Keep in this trak" }))
    fireEvent.click(screen.getByRole("button", { name: "Open" }))
    expect([pressed.keep.mock.calls, pressed.open.mock.calls]).toEqual([[["h-1"]], [["h-1"]]])
  })

  it("draws no press on talk for a viewer who may not drive", () => {
    drawn(
      { _tag: "AgentWorking", step: 2 },
      {
        more: [makeMidStepProposed({ id: "p-1", step: 2 }), makeHandOffProposed({ id: "h-1" })],
        detail: {
          midStep: [waiting],
          handOffProposals: [makeHandOffProposal({ id: "h-1" })],
        },
      },
    )
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull()
    // The gate stub's own button is the only Approve, and nothing is at a gate here.
    expect(screen.getAllByRole("listitem", { name: "review · running now" })).toHaveLength(1)
  })
})

describe("ComposeTab the orchestrator's rows", () => {
  it("draws the composer's run on the thread's background, its plan folded to one line", () => {
    drawn({ _tag: "AgentWorking", step: 2 })
    expect(screen.queryByRole("article", { name: "orchestrator" })).toBeNull()
    expect(screen.queryByRole("button", { name: /^orchestrator/ })).toBeNull()
    expect(
      screen.getByRole("button", {
        name: "Proposed a plan · Export a transcript",
      }),
    ).toBeTruthy()
  })

  it("draws a plan proposed after a prose reply under the reply and the person's answer", () => {
    drawn(
      { _tag: "AwaitingProposal" },
      {
        detail: {
          plan: undefined,
          log: [
            makeTrakCreated({ description: "where does the export live?" }),
            makeComposerReturned({
              sessionId: "s-plan",
              output: {
                type: "message",
                text: "In src/export. Want it changed?",
              },
            }),
            makeHumanActed({
              step: 0,
              action: { _tag: "Chat", message: "Yes, plan that step." },
              toComposer: true,
            }),
            makeComposerReturned({
              sessionId: "s-plan",
              output: {
                type: "proposal",
                title: "Change the export",
                steps: [
                  makeAgentStep({
                    agent: "build",
                    instruction: "do the thing",
                  }),
                ],
              },
            }),
          ],
        },
      },
    )
    const text = screen.getByRole("list", { name: "Compose thread" }).textContent
    const order = [
      "where does the export live?",
      "In src/export. Want it changed?",
      "Yes, plan that step.",
      "Change the export",
    ].map((words) => text.indexOf(words))
    expect(order.every((at) => at >= 0)).toBe(true)
    expect(order).toEqual(order.toSorted((a, b) => a - b))
  })
})
