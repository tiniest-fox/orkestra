import { describe, expect, it } from "vitest"
import { credentialsStripped } from "@orkestra/shared/github"
import { githubRefused } from "./github-refused.js"

const DENIED = "remote: Permission to acme/widgets.git denied to dana-k."
const HTTP403 =
  "fatal: unable to access 'https://github.com/acme/widgets.git/': The requested URL returned error: 403"

describe("githubRefused", () => {
  it("takes git's marked lines, in order, from behind the command's own echo", () => {
    const reason = `git push --quiet --no-verify origin +refs/heads/trak/x:refs/heads/trak/x exited 128: ${DENIED}\n${HTTP403}\nNothing names this commit until origin holds it.`

    expect(githubRefused("push", "trak/x", reason)).toStrictEqual({
      write: "push",
      ref: "trak/x",
      tool: "git",
      lines: [DENIED, HTTP403],
    })
  })

  it("takes git's ERROR: and fatal: lines over SSH", () => {
    const stderr =
      "ERROR: Permission to acme/widgets.git denied to dana-k.\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists."

    expect(githubRefused("delete", "trak/x", stderr)?.lines).toStrictEqual([
      "ERROR: Permission to acme/widgets.git denied to dana-k.",
      "fatal: Could not read from remote repository.",
    ])
  })

  it("leads a push with no credential with git's own fatal: line", () => {
    const stderr =
      "fatal: could not read Username for 'https://github.com': terminal prompts disabled"

    expect(
      githubRefused("push", "main", `git push origin main exited 128: ${stderr}`),
    ).toStrictEqual({ write: "push", ref: "main", tool: "git", lines: [stderr] })
  })

  it("takes gh's stderr whole, with its exit code, and reads none of it", () => {
    const why =
      "gh exited 1: GraphQL: dana-k does not have the correct permissions to execute `MergePullRequest` (mergePullRequest)"

    expect(githubRefused("merge", "#142", why)).toStrictEqual({
      write: "merge",
      ref: "#142",
      tool: "gh",
      exit: 1,
      lines: [
        "GraphQL: dana-k does not have the correct permissions to execute `MergePullRequest` (mergePullRequest)",
      ],
    })
  })

  it("reads a signed-out gh as exit 4, from open-pr's own line naming the command", () => {
    const output =
      "Could not open a pull request for trak/x.\n\ngh pr create exited 4:\nTo get started with GitHub CLI, please run:  gh auth login\n"

    expect(githubRefused("open", "trak/x", output)).toStrictEqual({
      write: "open",
      ref: "trak/x",
      tool: "gh",
      exit: 4,
      lines: ["To get started with GitHub CLI, please run:  gh auth login"],
    })
  })

  it("is undefined where neither tool said anything", () => {
    expect(githubRefused("push", "main", "git push had no answer from origin after 2m")).toBe(
      undefined,
    )
    expect(githubRefused("push", "main", "! [rejected] main -> main (fetch first)")).toBe(undefined)
  })

  it("takes the credentials out of a URL in a line it keeps", () => {
    const said = githubRefused(
      "push",
      "main",
      "fatal: unable to access 'https://dana-k:ghp_secret@github.com/acme/widgets.git/': 403",
    )

    expect(said?.lines).toStrictEqual([
      "fatal: unable to access 'https://github.com/acme/widgets.git/': 403",
    ])
  })
})

describe("credentialsStripped", () => {
  it("takes the user and token out of every https URL, and leaves an SSH user", () => {
    expect(
      credentialsStripped("https://x:tok@github.com/a and ssh://git@github.com/b and http://t@h/c"),
    ).toBe("https://github.com/a and ssh://git@github.com/b and http://h/c")
  })
})
