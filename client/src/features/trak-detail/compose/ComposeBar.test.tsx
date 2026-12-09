import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import ComposeBar from "./ComposeBar"
import type { Recomposing } from "../chat-bar/useRecompose"
import type { Filing } from "../useFile"

afterEach(cleanup)

const noop = (): void => undefined

const recomposing = (open: () => void): Recomposing => ({
  asking: false,
  open,
  cancel: noop,
  draft: "",
  write: noop,
  send: noop,
  isPending: false,
  disabled: false,
  said: undefined,
})

const filing = (file: () => void, said?: string): Filing => ({
  file,
  isPending: false,
  disabled: false,
  said,
})

describe("ComposeBar", () => {
  it("keeps the field shut while the presses a stuck step owes stay live beside it", () => {
    const [open, file] = [vi.fn<() => void>(), vi.fn<() => void>()]
    render(
      <ComposeBar
        approving={undefined}
        filing={filing(file)}
        recomposing={recomposing(open)}
        phone={false}
      />,
    )
    expect(screen.getByRole("textbox", { name: "Ask the composer" })).toHaveProperty(
      "disabled",
      true,
    )
    fireEvent.click(screen.getByRole("button", { name: "File it" }))
    fireEvent.click(screen.getByRole("button", { name: "Recompose" }))
    expect([file.mock.calls.length, open.mock.calls.length]).toEqual([1, 1])
  })

  it("says why a press beside it did not land", () => {
    render(
      <ComposeBar
        approving={undefined}
        filing={filing(noop, "the turn already ended")}
        recomposing={undefined}
        phone={false}
      />,
    )
    expect(screen.getByRole("alert").textContent).toBe("the turn already ended")
  })
})
