// Tier 1 (`testing-tiers`): the picker's offer and words, no React and no network.

import { describe, expect, it } from "vitest"
import type { EntryDto, ModelsDto } from "../../../api/types"
import { makeTurnFailed } from "../../../fixtures"
import { switchOffer, switchWords } from "./modelSwitch"

const MODELS: ModelsDto = {
  default: "codex/gpt-5.6-sol",
  allowed: ["opus", "sonnet", "codex/gpt-5.6-sol", "codex/gpt-5.6-mini"],
}

const agent = (name: string, continues?: string): EntryDto => ({
  type: "agent",
  agent: name,
  instruction: "do it",
  conversational: false,
  ...(continues === undefined ? {} : { continues }),
})

const PLAN: readonly EntryDto[] = [
  { type: "compose" },
  agent("survey"),
  agent("build"),
  agent("review"),
  agent("fixup", "2-build"),
  agent("polish", "4-fixup"),
]

const offer = (log = [makeTurnFailed({ step: 2 })], models: ModelsDto = MODELS) =>
  switchOffer(PLAN, log, 2, "codex/gpt-5.6-sol", "no codex credential", models)

describe("switchOffer", () => {
  it("lists every model in file order and turns off the failed CLI's", () => {
    expect(offer()?.rows).toEqual([
      { model: "opus", off: undefined },
      { model: "sonnet", off: undefined },
      { model: "codex/gpt-5.6-sol", off: "no codex credential" },
      { model: "codex/gpt-5.6-mini", off: "no codex credential" },
    ])
  })

  /** The file's default is on the failed CLI, so it cannot be the first pick. */
  it("picks the first runnable model where the default cannot run", () => {
    expect(offer()?.first).toBe("opus")
  })

  it("picks the default where it can run", () => {
    expect(offer(undefined, { ...MODELS, default: "sonnet" })?.first).toBe("sonnet")
  })

  it("offers nothing where no model runs on another CLI", () => {
    expect(offer(undefined, { default: "codex/a", allowed: ["codex/a", "codex/b"] })).toBe(
      undefined,
    )
  })

  it("offers nothing before the model list has answered", () => {
    expect(switchOffer(PLAN, [], 2, "codex/a", "x", undefined)).toBeUndefined()
  })

  it("names the later steps that continue this one, through each other", () => {
    expect(offer()?.followers).toEqual(["fixup", "polish"])
  })

  it("starts the step over where the failed turn had opened a conversation", () => {
    expect(offer()?.fresh).toBe(false)
    expect(offer([makeTurnFailed({ step: 2, sessionId: "s-1" })])?.fresh).toBe(true)
  })
})

describe("switchWords", () => {
  it("says what the pick does, and that the step starts over where it does", () => {
    const fresh = offer([makeTurnFailed({ step: 2, sessionId: "s-1" })])
    if (fresh === undefined) throw new Error("no offer")
    const words = switchWords(fresh, "codex/gpt-5.6-sol", "sonnet")
    expect(words.send).toBe("Start this step over on sonnet")
    expect(words.follow).toBe("fixup, polish continue this step, so they run on sonnet too.")
    expect(words.only).toBeUndefined()
  })

  it("replaces the list with a sentence where one model can run", () => {
    const one = offer(undefined, { default: "opus", allowed: ["opus", "codex/a"] })
    if (one === undefined) throw new Error("no offer")
    expect(switchWords(one, "codex/gpt-5.6-sol", "opus").only).toBe(
      "opus is the only model that runs on another CLI than codex.",
    )
  })
})
