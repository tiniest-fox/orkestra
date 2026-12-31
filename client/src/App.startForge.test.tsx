/**
 * Tier 2: a page drawn before its engine answers, in a browser that still holds the forge's
 * answers from an earlier visit. `main.tsx` restores those into the query cache, where they
 * must not pass for the engine's.
 */

import { dehydrate, type DehydratedState, hydrate, QueryClient } from "@tanstack/react-query"
import { act, renderHook, screen, within } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import {
  answers,
  asked,
  holdAnswer,
  installStart,
  mount,
  pass,
  release,
  stands,
} from "./App.start.support"
import type { ForgeListingDto } from "./api/types"
import { makeListing, makePullRequestSummary, makeTrak } from "./fixtures"
import { useEarlyPage } from "./hooks/useEarlyPage"
import { setProjectStart } from "./projectStart.support"
import { queryKeys } from "./queryCache"
import type * as Slots from "./slots"

vi.mock("./slots", async (real) => ({
  ...(await real<typeof Slots>()),
  useProjectStart: (await import("./projectStart.support")).useFakeProjectStart,
}))

const ONE = "trak/one"
const TWO = "trak/two"
const finished = (id: string, title: string, branch: string) =>
  makeTrak({ id, title, branch, state: { _tag: "Finished" } })
const LIST = {
  traks: [finished("one", "Row one", ONE), finished("two", "Row two", TWO)],
  archived: 0,
}
const clean = makePullRequestSummary({ state: "open", merging: "clean", checks: "passed" })

/** An older listing as storage gives it back: asked about `branches`, naming the first alone. */
const stored = (branches: readonly string[]): DehydratedState => {
  const earlier = new QueryClient()
  earlier.setQueryData<ForgeListingDto>(
    queryKeys.pullRequests(branches),
    makeListing({ entries: [{ branch: ONE, pull: clean }] }),
    { updatedAt: Date.now() - 60_000 },
  )
  return dehydrate(earlier)
}

/** Which forge parts the page still holds from its host, asked once the app has opened it. */
const held = (): string => {
  const { forge, pulls } = renderHook(useEarlyPage).result.current?.handed ?? {}
  return `${forge?._tag ?? "none"} ${pulls?.length ?? "none"}`
}

/** Each row's title, under the section it is filed in. */
const filed = (): readonly string[] =>
  within(screen.getByRole("main"))
    .getAllByText(/^(Ready to merge|Finished|In review|Row one|Row two|Asking GitHub…)$/)
    .map((node) => node.textContent)

installStart()

const HANDED_FORGE = {
  "pull requests": {
    lists: {
      list: LIST,
      pulls: [ONE, TWO].map((branch) => ({ branch, pull: clean, at: Date.now() })),
    },
    kept: "none 2",
  },
  "that there is no origin": {
    lists: { list: LIST, forge: { _tag: "NoOrigin" } },
    kept: "NoOrigin none",
  },
} as const satisfies Record<string, { readonly lists: Slots.HandedLists; readonly kept: string }>

it.each(
  (["pull requests", "that there is no origin"] as const).flatMap((what) =>
    (["before", "after"] as const).map((when) => ({ what, when })),
  ),
)(
  "keeps every row in its section when an older listing is restored $when the first render, over handed $what",
  async ({ what, when }) => {
    const { lists, kept } = HANDED_FORGE[what]
    answers.set("/api/traks", LIST)
    setProjectStart({ stand: "starting", name: "harbor", lists })
    // One listing asked about fewer branches, and one asked exactly what this page will ask.
    const older = {
      mutations: [],
      queries: [stored([ONE]), stored([ONE, TWO])].flatMap((s) => s.queries),
    }
    const client = await mount(undefined, when === "before" ? older : undefined)
    const first = filed()
    expect(first).toContain("Row two")
    expect(first).not.toContain("Finished")
    expect(first).not.toContain("Asking GitHub…")

    if (when === "after") act(() => hydrate(client, older))
    await pass(10)
    expect(client.getQueryData(queryKeys.pullRequests([ONE]))).toBeDefined()
    expect(filed()).toEqual(first)
    expect(held()).toBe(kept)
    expect(asked).toEqual([])

    // Live, with the forge's own answer still out: the restored one now answers the query.
    holdAnswer("/api/pull-requests")
    await stands("ready", lists)
    expect(asked).toContain("/api/pull-requests")
    expect(filed()).toEqual(first)
    expect(held()).toBe(kept)

    const draft = makePullRequestSummary({ state: "open", isDraft: true })
    answers.set(
      "/api/pull-requests",
      makeListing({ entries: [ONE, TWO].map((branch) => ({ branch, pull: draft })) }),
    )
    await release("/api/pull-requests")
    expect(held()).toBe("none none")
    expect(filed()).toEqual(["In review", "Row one", "Row two"])
  },
)
