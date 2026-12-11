import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import ComposeBar from "./ComposeBar"
import type { Recomposing } from "../chat-bar/useRecompose"
import type { Filing } from "../useFile"
import type { Asking } from "./useAskComposer"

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

const asking = (draft: string, send: () => void = noop, said?: string): Asking => ({
  draft,
  write: noop,
  send,
  isPending: false,
  disabled: false,
  said,
})

describe("ComposeBar", () => {
  it("sends what is typed to the composer", () => {
    const send = vi.fn<() => void>()
    render(
      <ComposeBar
        asking={asking("what about offline?", send)}
        closed={undefined}
        approving={undefined}
        filing={undefined}
        recomposing={undefined}
        phone={false}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Ask the orchestrator" }))
    expect(send).toHaveBeenCalledTimes(1)
  })

  it("shuts the field with its reason, while the presses a stuck step owes stay live", () => {
    const [open, file] = [vi.fn<() => void>(), vi.fn<() => void>()]
    render(
      <ComposeBar
        asking={asking("kept")}
        closed="The trak has ended — nothing to ask"
        approving={undefined}
        filing={filing(file)}
        recomposing={recomposing(open)}
        phone={false}
      />,
    )
    const field = screen.getByRole("textbox", { name: "Ask the orchestrator" })
    expect(field).toHaveProperty("disabled", true)
    expect(field.getAttribute("placeholder")).toBe("The trak has ended — nothing to ask")
    fireEvent.click(screen.getByRole("button", { name: "File it" }))
    fireEvent.click(screen.getByRole("button", { name: "Recompose" }))
    expect([file.mock.calls.length, open.mock.calls.length]).toEqual([1, 1])
  })

  it("says why a send did not land", () => {
    render(
      <ComposeBar
        asking={asking("hm", noop, "the trak is at rest")}
        closed={undefined}
        approving={undefined}
        filing={filing(noop, "the turn already ended")}
        recomposing={undefined}
        phone={false}
      />,
    )
    expect(screen.getByRole("alert").textContent).toBe("the trak is at rest")
  })
})
