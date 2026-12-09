import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { EventDto, TrakDetailDto } from "../../../api/types"
import {
  makeAgentReturned,
  makeAgentStep,
  makeCheckFailed,
  makeComposeEntry,
  makeComposerReturned,
  makeDetail,
  makeHandOffProposal,
  makeHandOffProposed,
  makeMidStepPlan,
  makeMidStepProposed,
  makePlan,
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
  it("draws every position as a row on one thread, the running one marked current", () => {
    drawn({ _tag: "AgentWorking", step: 2 })
    const thread = screen.getByRole("list", { name: "Compose thread" })
    const current = within(thread)
      .getAllByRole("listitem")
      .filter((li) => li.getAttribute("aria-current") === "step")
    expect(current).toHaveLength(1)
    expect(within(current[0] ?? thread).getByLabelText("Newest activity").textContent).toBe("Read")
  })

  it("folds what a position filed once it is settled, and opens it on a press", () => {
    drawn({ _tag: "AgentWorking", step: 2 })
    const fold = screen.getByRole("button", { name: "Filed its document · Summary" })
    expect(screen.queryByText("the export works")).toBeNull()
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull()
    fireEvent.click(fold)
    expect(screen.getByText("the export works")).toBeTruthy()
  })

  it("leaves the document open with the gate's presses while its position is at the gate", () => {
    drawn({ _tag: "AwaitingHuman", step: 1, kind: "approval" })
    expect(screen.getByText("the export works")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy()
  })

  it("draws a failed check's gate face on the document it judged", () => {
    drawn(
      { _tag: "AwaitingHuman", step: 1, kind: "checks" },
      { more: [makeCheckFailed({ step: 1, name: "verify", output: "expected 3 rows, got 2" })] },
    )
    expect(screen.getByText(/verify failed/)).toBeTruthy()
    expect(screen.getByText(/expected 3 rows, got 2/)).toBeTruthy()
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy()
  })

  it("closes the row the trak stopped at with the stopped notice, ahead of the rows after it", () => {
    drawn(
      { _tag: "Failed", error: "claude exited 1", kind: "agent" },
      {
        more: [makeTurnFailed({ step: 1, sessionId: "s-1" })],
        failure: <p>The agent gave up</p>,
      },
    )
    const items = within(screen.getByRole("list", { name: "Compose thread" })).getAllByRole(
      "listitem",
    )
    const at = (text: RegExp): number => items.findIndex((li) => text.test(li.textContent))
    const notice = at(/^The agent gave up$/)
    expect(notice).toBeGreaterThan(at(/^build/))
    expect(notice).toBeLessThan(at(/^review/))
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
  const approval = { approve, isPending: false, disabled: false, said: undefined }
  const deciding = { open, keep, isPending: false, disabled: false, said: undefined }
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
    const entry = screen.getByRole("listitem", { name: "review · running now" })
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
        name: "Plan waiting on build · back to the composer with its document when you approve",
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
        detail: { midStep: [waiting], handOffProposals: [makeHandOffProposal({ id: "h-1" })] },
      },
    )
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull()
    // The gate stub's own button is the only Approve, and nothing is at a gate here.
    expect(screen.getAllByRole("listitem", { name: "review · running now" })).toHaveLength(1)
  })
})
