/**
 * Tier 1 (`testing-tiers`): the options factory, with no React and no network. The guards
 * live in the hook and are asserted where the press is drawn: `FinishedActs.test.tsx`.
 */

import { describe, expect, it, vi } from "vitest"
import { RefusedError } from "../../../../api/http"
import { mergePullRequestMutationOptions, pullRefusedWords } from "./useMergePullRequest"

const ID = "trak-1"

const spyCache = (settle: Promise<void> = Promise.resolve()) => {
  const keys: unknown[][] = []
  return {
    keys,
    invalidateQueries: ({ queryKey }: { readonly queryKey: readonly unknown[] }) => {
      keys.push([...queryKey])
      return settle
    },
  }
}

describe("mergePullRequestMutationOptions", () => {
  /** The pull request too: the forge's next answer is the only record of the merge. */
  it("invalidates the detail, the list and the trak's pull request", async () => {
    const cache = spyCache()
    await mergePullRequestMutationOptions(ID, cache, () => Promise.resolve()).onSuccess()

    expect(cache.keys).toEqual([["trak", ID], ["traks"], ["pull-request", ID]])
  })

  it("returns the invalidation, so the press stays busy across the refetch", async () => {
    let release!: () => void
    const cache = spyCache(
      new Promise<void>((resolve) => {
        release = resolve
      }),
    )
    const settled = vi.fn<() => void>()

    const pending = mergePullRequestMutationOptions(ID, cache, () => Promise.resolve())
      .onSuccess()
      .then(settled)

    await Promise.resolve()
    expect(settled).not.toHaveBeenCalled()
    release()
    await pending
    expect(settled).toHaveBeenCalled()
  })
})

describe("pullRefusedWords", () => {
  const PATH = "/api/traks/trak-1/merge-pull-request"
  const AUTH = "To get started with GitHub CLI, please run:  gh auth login"

  it("heads a signed-out gh by what it could not do, and names gh auth login after gh's lines", () => {
    const why = `gh exited 4: ${AUTH}`
    const refused = new RefusedError(
      409,
      {
        _tag: "PullNotMerged",
        why,
        github: { write: "merge", ref: "#41", tool: "gh", exit: 4, lines: [AUTH] },
      },
      PATH,
    )
    expect(pullRefusedWords(refused)).toStrictEqual({
      head: "gh could not merge #41",
      lines: [AUTH],
      fix: "gh is not signed in to GitHub. Run gh auth login on the engine’s machine, then merge again.",
      full: why,
    })
  })

  it("has nothing to say where GitHub said nothing", () => {
    const none = new RefusedError(409, { _tag: "PullNotMerged", why: "no pull request" }, PATH)
    expect(pullRefusedWords(none)).toBeUndefined()
    expect(pullRefusedWords(new Error("offline"))).toBeUndefined()
  })
})
