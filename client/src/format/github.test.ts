// Tier 1 (`testing-tiers`): pure words, no React and no network.

import { describe, expect, it } from "vitest"
import type { GitHubRefusedDto } from "../api/types"
import { githubWords, refusedHead, refusedWords } from "./github"

const DENIED = "remote: Permission to acme/widgets.git denied to dana-k."
const GH_AUTH = "To get started with GitHub CLI, please run:  gh auth login"

const git = (write: GitHubRefusedDto["write"], ref: string): GitHubRefusedDto => ({
  write,
  ref,
  tool: "git",
  lines: [DENIED],
})
const gh = (write: GitHubRefusedDto["write"], ref: string, exit: number): GitHubRefusedDto => ({
  write,
  ref,
  tool: "gh",
  exit,
  lines: [GH_AUTH],
})

describe("refusedHead", () => {
  it("names the write GitHub refused and what it was to", () => {
    expect(refusedHead(git("push", "trak/x"))).toBe("GitHub refused the push of trak/x")
    expect(refusedHead(git("delete", "trak/x"))).toBe("GitHub refused the deletion of trak/x")
    expect(refusedHead(gh("merge", "#142", 1))).toBe("GitHub refused the merge of #142")
    expect(refusedHead(gh("open", "goal/x", 1))).toBe("GitHub refused the pull request for goal/x")
  })

  it("says gh could not, where gh never reached GitHub to be refused", () => {
    expect(refusedHead(gh("merge", "#142", 4))).toBe("gh could not merge #142")
    expect(refusedHead(gh("open", "goal/x", 4))).toBe(
      "gh could not open the pull request for goal/x",
    )
  })
})

describe("githubWords", () => {
  it("names both causes for a git refusal and a gh exit 1, which only GitHub's prose tells apart", () => {
    for (const said of [git("push", "main"), gh("merge", "#142", 1)]) {
      expect(githubWords(said, "full").fix).toBe(
        "Get write access to this repository on GitHub, or sign in to GitHub, then retry.",
      )
    }
  })

  it("opens the fix line with gh's sign-in for its exit 4, after GitHub's lines", () => {
    const words = githubWords(gh("merge", "#142", 4), "gh exited 4: …", "merge again")
    expect(words.lines).toStrictEqual([GH_AUTH])
    expect(words.fix).toBe(
      "gh is not signed in to GitHub. Run gh auth login on the engine’s machine, then merge again.",
    )
  })

  it("keeps GitHub's lines and the full text as they came", () => {
    const words = refusedWords(git("push", "main"), `push: git push exited 128: ${DENIED}`)
    expect(words).toStrictEqual({
      head: "GitHub refused the push of main",
      lines: [DENIED],
      fix: "Get write access to this repository on GitHub, or sign in to GitHub, then retry.",
      full: `push: git push exited 128: ${DENIED}`,
    })
  })
})
