/**
 * Tier 2 (`testing-tiers`): RTL, no network — a server request waiting for its owner with and
 * without a host's Connect, and the card once answered.
 *
 * **The failure worth a render test is a card that lies about what is owed**: an answered
 * request still asking, one drawn as connected that was carried on without, or a public
 * build asking a question its one press cannot answer.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { makeDetail } from "../../../fixtures"
import type * as Slots from "../../../slots"
import type { ServerConnectProps } from "../../../slots"
import ServerRequestCard from "./ServerRequestCard"
import ServerRequestPresses from "./gate/ServerRequestPresses"
import type { AnsweringServer } from "../useAnswerServer"

/* A host's Connect where a test fills the slot, drawing nothing and recording what it was
   handed; `undefined`, the public default, everywhere else. Read at render through the
   getter, so each test picks its build. */
const slot = vi.hoisted((): { connect: ((props: ServerConnectProps) => null) | undefined } => ({
  connect: undefined,
}))
vi.mock("../../../slots", async (real) => ({
  ...(await real<typeof Slots>()),
  get ServerConnect() {
    return slot.connect
  },
}))

const connect = vi.fn<(props: ServerConnectProps) => null>(() => null)

afterEach(() => {
  cleanup()
  connect.mockClear()
  slot.connect = undefined
})

const ASK = { server: "Slack", reason: "The release notes go to #launches." }

/* Inert: either press spends money, and nothing here presses one. */
const answering = (said?: string, over: Partial<AnsweringServer> = {}): AnsweringServer => ({
  send: () => undefined,
  pending: undefined,
  disabled: false,
  said,
  ...over,
})

const presses = (said?: string, over: Partial<AnsweringServer> = {}) => (
  <ServerRequestPresses
    asker={{ trak: makeDetail() }}
    server="Slack"
    answering={answering(said, over)}
  />
)

/** The props the host's Connect was last handed. */
const connectProps = () => connect.mock.lastCall?.[0]

describe("a request the owner is standing at, with no host", () => {
  it("quotes the reason and offers only Carry on without it", () => {
    render(
      <ServerRequestCard asker="step" request={ASK} actions={presses()} connected={undefined} />,
    )
    expect(screen.getByText("Asks to use Slack")).toBeTruthy()
    expect(screen.getByText("The release notes go to #launches.")).toBeTruthy()
    expect(screen.getByText("Carry on without Slack?")).toBeTruthy()
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Carry on without it"])
  })

  it("puts a refused press in place of the question", () => {
    render(
      <ServerRequestCard
        asker="step"
        request={ASK}
        actions={presses("Something is already driving this trak.")}
        connected={undefined}
      />,
    )
    expect(screen.getByRole("alert").textContent).toBe("Something is already driving this trak.")
    expect(screen.queryByText("Carry on without Slack?")).toBeNull()
  })
})

describe("a request the owner is standing at, under a host", () => {
  it("asks the Connect question and draws the host's press beside Carry on without it", () => {
    slot.connect = connect
    render(
      <ServerRequestCard asker="step" request={ASK} actions={presses()} connected={undefined} />,
    )
    expect(screen.getByText("Connect your Slack account?")).toBeTruthy()
    expect(connectProps()).toMatchObject({ server: "Slack", disabled: false, busy: false })
  })
})

describe("an answer in flight, under a host", () => {
  beforeEach(() => {
    slot.connect = connect
  })

  it("disables both presses and spins Carry on without it, when that was the answer", () => {
    render(
      <ServerRequestCard
        asker="step"
        request={ASK}
        actions={presses(undefined, { pending: false, disabled: true })}
        connected={undefined}
      />,
    )
    const carryOn = screen.getByRole("button", { name: "Carry on without it" })
    expect(carryOn.hasAttribute("disabled")).toBe(true)
    expect(carryOn.querySelector(".animate-spin")).not.toBeNull()
    expect(connectProps()).toMatchObject({ disabled: true, busy: false })
  })

  it("spins the host's Connect and not Carry on without it, when Connect was the answer", () => {
    render(
      <ServerRequestCard
        asker="step"
        request={ASK}
        actions={presses(undefined, { pending: true, disabled: true })}
        connected={undefined}
      />,
    )
    const carryOn = screen.getByRole("button", { name: "Carry on without it" })
    expect(carryOn.hasAttribute("disabled")).toBe(true)
    expect(carryOn.querySelector(".animate-spin")).toBeNull()
    expect(connectProps()).toMatchObject({ disabled: true, busy: true })
  })
})

describe("a request the owner answered", () => {
  it("says it connected, drops the reason, and offers nothing to press", () => {
    render(<ServerRequestCard asker="step" request={ASK} actions={undefined} connected />)
    expect(screen.getByText("Asked to use Slack")).toBeTruthy()
    expect(screen.getByText(/Connected — the session resumed with Slack/)).toBeTruthy()
    expect(screen.queryByText("The release notes go to #launches.")).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("says it carried on without it", () => {
    render(<ServerRequestCard asker="step" request={ASK} actions={undefined} connected={false} />)
    expect(screen.getByText(/Carried on without it — the session was told Slack/)).toBeTruthy()
    expect(screen.queryByText(/Connected/)).toBeNull()
  })
})
