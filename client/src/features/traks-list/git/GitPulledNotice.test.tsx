/**
 * Tier 2: the pull's notice puts itself away when its countdown ends, keeps its dismiss,
 * and starts the countdown again for a newer pull.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import GitPulledNotice from "./GitPulledNotice"

afterEach(cleanup)

const pulled = { at: 50, title: "Pulled 3 commits from origin/main", body: "Files changed." }

describe("GitPulledNotice", () => {
  it("dismisses itself when the countdown's bar has emptied", () => {
    const dismiss = vi.fn<() => void>()
    render(<GitPulledNotice pulled={pulled} tap={false} dismiss={dismiss} />)
    expect(dismiss).not.toHaveBeenCalled()
    fireEvent.animationEnd(screen.getByRole("timer", { name: "Closes by itself" }))
    expect(dismiss).toHaveBeenCalledTimes(1)
  })

  it("still dismisses on a press", () => {
    const dismiss = vi.fn<() => void>()
    render(<GitPulledNotice pulled={pulled} tap dismiss={dismiss} />)
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(dismiss).toHaveBeenCalledTimes(1)
  })

  it("draws a fresh bar for a newer pull, so its countdown starts again", () => {
    const { rerender } = render(
      <GitPulledNotice pulled={pulled} tap={false} dismiss={() => undefined} />,
    )
    const first = screen.getByRole("timer")
    rerender(
      <GitPulledNotice pulled={{ ...pulled, at: 90 }} tap={false} dismiss={() => undefined} />,
    )
    expect(screen.getByRole("timer")).not.toBe(first)
  })
})
