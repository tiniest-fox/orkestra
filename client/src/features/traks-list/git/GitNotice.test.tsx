/**
 * Tier 2: the Push bar's notice for a push GitHub refused — GitHub's lines lead under the
 * title, and git's whole text is still there, at desk width and on a phone alike.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import GitNotice from "./GitNotice"
import type { GitProblem } from "./gitView"

afterEach(cleanup)

const DENIED = "remote: Permission to acme/widgets.git denied to dana-k."
const MESSAGE = `push: git push origin refs/heads/main:refs/heads/main exited 128: ${DENIED}`
const FIX = "Get write access to this repository on GitHub, or sign in to GitHub, then retry."

const PROBLEM: GitProblem = {
  key: "failure:40",
  tone: "bad",
  title: "GitHub refused the push of main",
  body: MESSAGE,
  files: [],
  word: "Failed",
  fix: undefined,
  github: { lines: [DENIED], fix: FIX, full: MESSAGE },
}

describe("a push GitHub refused, on the Push bar", () => {
  it.each([false, true])(
    "leads with GitHub's line, then the fix, then git's text (tap %s)",
    (tap) => {
      render(
        <GitNotice
          problem={PROBLEM}
          idle
          tap={tap}
          fix={() => undefined}
          dismiss={() => undefined}
          resolveOff={undefined}
        />,
      )
      const shown = screen.getByRole("alert").textContent
      expect(shown.startsWith("GitHub refused the push of main")).toBe(true)
      expect(shown.indexOf(DENIED)).toBeLessThan(shown.indexOf(FIX))
      expect(shown.lastIndexOf(MESSAGE)).toBeGreaterThan(shown.indexOf(FIX))
      fireEvent.click(screen.getByRole("button", { name: "Show all of it" }))
      expect(screen.getByRole("button", { name: "Show less" })).toBeDefined()
    },
  )
})
