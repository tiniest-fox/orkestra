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

const filing = () => ({
  file: vi.fn<() => void>(),
  isPending: false,
  disabled: false,
  said: undefined,
})

describe("the presses beside the bar at a gate with nothing filed, while a note waits", () => {
  it("draws no words of the note at rest, and shows them on hover without stealing the press", () => {
    const r = recomposing(true)
    render(<BreakOut approving={undefined} filing={filing()} recomposing={r} phone={false} />)
    expect(names()).toEqual(["File it", "Recompose — your note waits"])
    expect(screen.queryByRole("tooltip")).toBeNull()

    const press = screen.getByRole("button", { name: "Recompose — your note waits" })
    fireEvent.mouseEnter(press.parentElement?.parentElement ?? press)
    expect(screen.getByRole("tooltip").textContent).toContain("split the parser out first")
    expect(screen.getByText("Recompose runs with it.")).toBeDefined()

    fireEvent.click(press)
    expect(r.open).toHaveBeenCalledOnce()
    expect(screen.queryByRole("tooltip")).toBeNull()
  })

  it("keeps the phone's menu, and carries the note on its Recompose item", () => {
    const r = recomposing(true)
    render(<BreakOut approving={undefined} filing={filing()} recomposing={r} phone />)
    expect(screen.queryByText("“split the parser out first”")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "More actions — your note waits" }))
    const item = screen.getByRole("menuitem", { name: /Recompose/ })
    expect(item.textContent).toContain("split the parser out first")
    fireEvent.click(item)
    expect(r.open).toHaveBeenCalledOnce()
  })

  it("leaves both as they were where no note waits", () => {
    render(
      <BreakOut approving={undefined} filing={filing()} recomposing={recomposing(false)} phone />,
    )
    expect(screen.getByRole("button", { name: "More actions" })).toBeDefined()
  })
})
