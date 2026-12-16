import { Either, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Questions } from "./questions.js"

const decode = Schema.decodeUnknownEither(Questions)

describe("Question — options", () => {
  it("accepts a question with no `options` key, as the prompt allows, and reads it as none", () => {
    const decoded = decode({
      type: "questions",
      questions: [{ question: "What should the flag be called?" }],
    })
    expect(Either.getOrThrow(decoded).questions).toEqual([
      { question: "What should the flag be called?", options: [] },
    ])
  })

  it("decodes a question with options exactly as before", () => {
    const options = [
      { label: "list only", description: "Smallest change.", recommended: true },
      { label: "all commands" },
    ]
    const decoded = decode({
      type: "questions",
      questions: [{ question: "Which commands?", context: "Both work.", options }],
    })
    expect(Either.getOrThrow(decoded).questions).toEqual([
      { question: "Which commands?", context: "Both work.", options },
    ])
  })

  it("still refuses two recommended options", () => {
    const options = [
      { label: "a", recommended: true },
      { label: "b", recommended: true },
    ]
    const decoded = decode({ type: "questions", questions: [{ question: "Which?", options }] })
    expect(Either.isLeft(decoded)).toBe(true)
  })
})
