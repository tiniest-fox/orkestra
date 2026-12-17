/**
 * Tier 2: the two count badges — the drawer's Changes tab and the list row's mark — ask for
 * the uncommitted slice's counts alone, and count the same files a whole answer would.
 */

import type { ReactNode } from "react"
import { HttpResponse, http } from "msw"
import { setupServer } from "msw/node"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import type { ChangesDto } from "../api/types"
import { makeTrak } from "../fixtures"
import { useStepFiles } from "../features/traks-list/useStepFiles"
import { useUncommittedFiles } from "./useUncommittedFiles"

/** Two files and three the cap dropped, with no lines — what the `counts` form answers. */
const COUNTED: ChangesDto = {
  at: "uncommitted",
  files: ["a.ts", "b.ts"].map((path) => ({
    path,
    change: "modified",
    additions: 4,
    deletions: 1,
    binary: false,
    omitted: "deferred",
    hunks: [],
  })),
  omittedFiles: 3,
}

const asked: URL[] = []

const server = setupServer(
  http.get("*/api/traks/:id/changes", ({ request }) => {
    asked.push(new URL(request.url))
    return HttpResponse.json(COUNTED)
  }),
)

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" })
})
afterEach(() => {
  cleanup()
  asked.length = 0
})
afterAll(() => {
  server.close()
})

const wrapper = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
)

describe("the uncommitted count badges", () => {
  it("the drawer's tab counts every file from an answer that carries no lines", async () => {
    const { result } = renderHook(() => useUncommittedFiles("t1", "s1"), { wrapper })

    await waitFor(() => expect(result.current).toBe(5))
    expect(asked.map((url) => url.searchParams.get("view"))).toEqual(["counts"])
    expect(asked[0]?.searchParams.get("at")).toBe("uncommitted")
  })

  it("the list row's mark asks the same form and draws the same count", async () => {
    const working = makeTrak({
      id: "w",
      state: { _tag: "AgentWorking", step: 2 },
      running: true,
      context: {
        held: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 1, cacheWriteTokens: 1 },
        window: 200_000,
      },
    })
    const { result } = renderHook(() => useStepFiles([working]), { wrapper })

    await waitFor(() => expect(result.current.get("w")).toBe(5))
    expect(asked.map((url) => url.searchParams.get("view"))).toEqual(["counts"])
  })
})
