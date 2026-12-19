/**
 * The copy presses on an agent's message: the message's press writes the markdown the agent
 * wrote, byte for byte, and each fence's press writes that fence's contents alone.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import AgentMessage from "./AgentMessage"

// The mermaid theme is picked by asking `matchMedia`; this pins it to light.
beforeAll(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})
afterAll(() => {
  vi.unstubAllGlobals()
})

const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve())
beforeEach(() => {
  writeText.mockClear()
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
})
afterEach(cleanup)

/** What the press at `name` wrote, once the write has been asked for. */
const copiedBy = async (name: string, at = 0): Promise<string | undefined> => {
  const press = screen.getAllByRole("button", { name }).at(at)
  if (press === undefined) throw new Error(`no press named ${name} at ${at}`)
  await userEvent.click(press)
  await waitFor(() => {
    expect(writeText).toHaveBeenCalledTimes(1)
  })
  return writeText.mock.calls[0]?.[0]
}

describe("AgentMessage", () => {
  it("copies the message's markdown exactly as the agent wrote it", async () => {
    const source = [
      "## What changed",
      "",
      "The **parser** is _faster_ now.",
      "",
      "| Case | Before | After |",
      "| --- | ---: | :-- |",
      "| cold | 40ms | 4ms |",
      "",
      "```ts",
      "const x = 1  ",
      "```",
      "",
    ].join("\n")
    render(<AgentMessage text={source} />)

    expect(await copiedBy("Copy message")).toBe(source)
  })

  it("copies a labelled code fence's contents without its fence lines or label", async () => {
    render(<AgentMessage text={"Run this:\n\n```bash\npnpm check\npnpm lint\n```\n"} />)

    expect(await copiedBy("Copy code")).toBe("pnpm check\npnpm lint")
  })

  it("copies a mermaid fence's source rather than the diagram drawn from it", async () => {
    const diagram = "flowchart LR\n  a --> b"
    render(<AgentMessage text={`\`\`\`mermaid\n${diagram}\n\`\`\``} />)

    expect(await copiedBy("Copy code")).toBe(diagram)
  })

  it("draws a press per fence, each copying its own contents", async () => {
    render(<AgentMessage text={"```diff\n-a\n+b\n```\n\nthen\n\n```\nplain output\n```"} />)

    expect(screen.getAllByRole("button", { name: "Copy code" })).toHaveLength(2)
    expect(await copiedBy("Copy code", 1)).toBe("plain output")
    writeText.mockClear()
    expect(await copiedBy("Copy code", 0)).toBe("-a\n+b")
  })
})
