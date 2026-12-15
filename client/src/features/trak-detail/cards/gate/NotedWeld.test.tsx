/**
 * Tier 2: the gate's presses while a note waits behind Recompose, on the card and beside the
 * bar, and the band that quotes the note. Where the band reaches a card is `TurnsView`'s.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { Approval } from "../../useApprove"
import type { Recomposing } from "../../chat-bar/useRecompose"
import BreakOut from "../../chat-bar/BreakOut"
import GatePresses from "./GatePresses"
import NoteBand from "./NoteBand"

afterEach(cleanup)

const note = { at: "2-review", text: "split the parser out first" }

const approval = (): Approval => ({
  approve: vi.fn<() => void>(),
  approveWith: () => undefined,
  isPending: false,
  disabled: false,
  said: undefined,
})

const recomposing = (noted: boolean): Recomposing => ({
  asking: false,
  open: vi.fn<() => void>(),
  note: noted ? note : undefined,
  from: undefined,
  cancel: () => undefined,
  draft: "",
  write: () => undefined,
  send: () => undefined,
  isPending: false,
  disabled: false,
  said: undefined,
})

const names = (): readonly string[] =>
  screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)

describe("the gate's presses while a note waits", () => {
  it("leads with Recompose on the card, and Approve says it drops the note", () => {
    const [a, r] = [approval(), recomposing(true)]
    render(<GatePresses approval={a} recomposing={r} />)
    expect(names()).toEqual(["Recompose — your note waits", "Approve, drop note"])
    expect(screen.getByText("Approve, drop note")).toBeDefined()
    fireEvent.click(screen.getByRole("button", { name: "Recompose — your note waits" }))
    expect(r.open).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole("button", { name: "Approve, drop note" }))
    expect(a.approve).toHaveBeenCalledOnce()
  })

  it("keeps Approve first where no note waits", () => {
    render(<GatePresses approval={approval()} recomposing={recomposing(false)} />)
    expect(names()).toEqual(["Approve", "Recompose"])
  })

  it("turns the bar's weld around too, glyphs alone", () => {
    render(
      <BreakOut approving={approval()} filing={undefined} recomposing={recomposing(true)} phone />,
    )
    expect(names()).toEqual(["Recompose — your note waits", "Approve, drop note"])
    expect(screen.queryByText("Approve, drop note")).toBeNull()
  })
})

describe("NoteBand", () => {
  it("quotes the note, names its step, and says what each press does with it", () => {
    render(<NoteBand note={note} />)
    expect(screen.getByRole("note", { name: "Your note on 2-review" })).toBeDefined()
    expect(screen.getByText("“split the parser out first”", { exact: false })).toBeDefined()
    expect(screen.getByText("Recompose runs with it. Approve drops it.")).toBeDefined()
  })
})
