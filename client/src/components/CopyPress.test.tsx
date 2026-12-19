/**
 * What a copy press says after a press: that it copied, through the fallback where the
 * clipboard API is missing, and that it failed where nothing reached the clipboard.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import CopyPress from "./CopyPress"

const execCommand = vi.fn<(command: string) => boolean>(() => true)

const withClipboard = (clipboard: unknown): void => {
  Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true })
  Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true })
}

afterEach(() => {
  cleanup()
  execCommand.mockReset()
  vi.useRealTimers()
})

describe("CopyPress", () => {
  it("confirms a copy, then offers the copy again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    withClipboard({ writeText: () => Promise.resolve() })
    render(<CopyPress text="hello" what="message" />)

    await userEvent.click(screen.getByRole("button", { name: "Copy message" }))

    expect(await screen.findByRole("button", { name: "Copied the message" })).toBeDefined()
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(screen.getByRole("button", { name: "Copy message" })).toBeDefined()
  })

  it("copies through a hidden field where the clipboard API is missing", async () => {
    withClipboard(undefined)
    execCommand.mockReturnValue(true)
    render(<CopyPress text="hello" what="code" />)

    await userEvent.click(screen.getByRole("button", { name: "Copy code" }))

    expect(await screen.findByRole("button", { name: "Copied the code" })).toBeDefined()
    expect(execCommand).toHaveBeenCalledWith("copy")
    expect(document.querySelector("textarea")).toBeNull()
  })

  it("falls back where the clipboard API refuses the write", async () => {
    withClipboard({ writeText: () => Promise.reject(new Error("NotAllowedError")) })
    execCommand.mockReturnValue(true)
    render(<CopyPress text="hello" what="code" />)

    await userEvent.click(screen.getByRole("button", { name: "Copy code" }))

    expect(await screen.findByRole("button", { name: "Copied the code" })).toBeDefined()
    expect(execCommand).toHaveBeenCalledWith("copy")
  })

  it("says the copy failed, not that it copied, where the fallback fails too", async () => {
    withClipboard(undefined)
    execCommand.mockReturnValue(false)
    render(<CopyPress text="hello" what="code" />)

    await userEvent.click(screen.getByRole("button", { name: "Copy code" }))

    expect(await screen.findByRole("button", { name: "Could not copy the code" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Copied the code" })).toBeNull()
  })
})
