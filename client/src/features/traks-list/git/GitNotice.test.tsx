/**
 * Tier 2: the Push bar's notice for a push GitHub refused — GitHub's lines lead under the
 * title, and git's whole text is still there, at desk width and on a phone alike. Then a
 * Set from origin that failed: red, git's text, and the press offered again.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { makeHostGit } from "../../../fixtures"
import GitNotice from "./GitNotice"
import { gitView } from "./gitView"
import type { GitFix, GitProblem } from "./gitView"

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

describe("a Set from origin that failed", () => {
  const GIT = "fatal: unable to access 'https://example.test/acme.git/': Could not resolve host"
  const failure = { action: "set-head", message: GIT, at: 40 } as const
  const failed = gitView(
    makeHostGit({ originHead: "unset", failure }),
    undefined,
    undefined,
    undefined,
    40,
  )

  it.each([false, true])(
    "says so in red, quotes git, and offers the press again (tap %s)",
    (tap) => {
      const fixed: GitFix[] = []
      if (failed.problem === undefined) throw new Error("no problem drawn")
      render(
        <GitNotice
          problem={failed.problem}
          idle
          tap={tap}
          fix={(fix) => fixed.push(fix)}
          dismiss={() => undefined}
          resolveOff={undefined}
        />,
      )
      const alert = screen.getByRole("alert")
      expect(alert.textContent).toContain("Could not ask origin for its default branch")
      expect(alert.textContent).toContain("Nothing changed, and traks still cannot merge.")
      expect(alert.textContent).toContain(GIT)
      expect(alert.querySelector(".text-tone-bad")).not.toBeNull()
      expect(failed.originHead?.mark).toBe("bad")
      fireEvent.click(screen.getByRole("button", { name: "Set from origin" }))
      expect(fixed).toEqual([{ _tag: "SetHead", label: "Set from origin" }])
    },
  )
})
