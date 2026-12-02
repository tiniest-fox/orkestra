/**
 * Tier 2 (`testing-tiers`): RTL, no network — a server request waiting for its owner under
 * the public slots, and the card once answered.
 *
 * **The failure worth a render test is a card that lies about what is owed**: an answered
 * request still asking, one drawn as connected that was carried on without, or a public
 * build asking a question its one press cannot answer.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { makeDetail } from "../../../fixtures"
import ServerRequestCard from "./ServerRequestCard"
import ServerRequestPresses, { type AnsweringServer } from "./gate/ServerRequestPresses"

afterEach(cleanup)

const ASK = { server: "Slack", reason: "The release notes go to #launches." }

/* Inert: either press spends money, and nothing here presses one. */
const answering = (said?: string): AnsweringServer => ({
  send: () => undefined,
  isPending: false,
  disabled: false,
  said,
})

const presses = (said?: string) => (
  <ServerRequestPresses trak={makeDetail()} server="Slack" answering={answering(said)} />
)

describe("a request the owner is standing at, with no host", () => {
  it("quotes the reason and offers only Carry on without it", () => {
    render(<ServerRequestCard request={ASK} actions={presses()} connected={undefined} />)
    expect(screen.getByText("Asks to use Slack")).toBeTruthy()
    expect(screen.getByText("The release notes go to #launches.")).toBeTruthy()
    expect(screen.getByText("Carry on without Slack?")).toBeTruthy()
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Carry on without it"])
  })

  it("puts a refused press in place of the question", () => {
    render(
      <ServerRequestCard
        request={ASK}
        actions={presses("Something is already driving this trak.")}
        connected={undefined}
      />,
    )
    expect(screen.getByRole("alert").textContent).toBe("Something is already driving this trak.")
    expect(screen.queryByText("Carry on without Slack?")).toBeNull()
  })
})

describe("a request the owner answered", () => {
  it("says it connected, drops the reason, and offers nothing to press", () => {
    render(<ServerRequestCard request={ASK} actions={undefined} connected />)
    expect(screen.getByText("Asked to use Slack")).toBeTruthy()
    expect(screen.getByText(/Connected — the session resumed with Slack/)).toBeTruthy()
    expect(screen.queryByText("The release notes go to #launches.")).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("says it carried on without it", () => {
    render(<ServerRequestCard request={ASK} actions={undefined} connected={false} />)
    expect(screen.getByText(/Carried on without it — the session was told Slack/)).toBeTruthy()
    expect(screen.queryByText(/Connected/)).toBeNull()
  })
})
