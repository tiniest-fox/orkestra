/**
 * Tier 2: a card spends no main-thread time colouring lines nobody can see. The tokenizer is
 * replaced by a recorder of what it was handed, which is the cost: every string handed over
 * is a string shiki runs a grammar across.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render } from "@testing-library/react"
import { makeFileChange } from "../../../fixtures"
import ChangeFile from "./ChangeFile"

const handed = vi.hoisted((): string[][] => [])

vi.mock("../../../hooks/useTokens", () => ({
  useTokens: (_: unknown, texts: readonly string[]) => {
    handed.push([...texts])
    return undefined
  },
}))

afterEach(() => {
  cleanup()
  handed.length = 0
})

const card = (folded: boolean, near: boolean) => (
  <ChangeFile
    file={makeFileChange()}
    gutter="pair"
    folded={folded}
    onFold={() => undefined}
    hold={() => undefined}
    near={near}
  />
)

/** Whether the tokenizer was last handed any text to colour. */
const coloured = (): boolean => (handed.at(-1) ?? []).some((text) => text !== "")

describe("ChangeFile's colouring", () => {
  it("colours nothing while the card is folded, even near the view", () => {
    render(card(true, true))
    expect(coloured()).toBe(false)
  })

  it("colours nothing while the card is a screen away from the view", () => {
    render(card(false, false))
    expect(coloured()).toBe(false)
  })

  it("colours the card once it is open and near", () => {
    const { rerender } = render(card(false, false))
    rerender(card(false, true))
    expect(coloured()).toBe(true)
  })
})
