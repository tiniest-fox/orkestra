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
  makePlan,
  makeSession,
  makeSpawned,
  makeTool,
  makeTrakCreated,
  makeTurnFailed,
} from "../../../fixtures"
import { familyBands } from "../family/family"
import ComposeTab from "./ComposeTab"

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
  }: { readonly more?: readonly EventDto[]; readonly failure?: ReactNode } = {},
) => {
  const onPick = vi.fn<(key: string) => void>()
  const trak = makeDetail({
    id: "t-1",
    state,
    plan,
    log: [...log, ...more],
    transcript: [...transcript],
  })
  render(
    <ComposeTab
      bands={familyBands(trak, new Map(), [], 0)}
      gate={{
        actions: <button type="button">Approve</button>,
        answering: undefined,
        planning: undefined,
        cancelling: undefined,
      }}
      agents={[]}
      handOffBase={undefined}
      failure={failure}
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
