/**
 * Tier 2: the two count badges — the drawer's Changes tab and the list row's mark — ask for
 * the uncommitted slice's counts alone, count the same files a whole answer would, and share
 * one ask for one state of a trak.
 */

import type { ReactNode } from "react"
import { HttpResponse, http } from "msw"
import { setupServer } from "msw/node"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import type { ChangesDto } from "../api/types"
import { makeTrak } from "../fixtures"
import { queryKeys } from "../queryCache"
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
  server.resetHandlers()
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
    const { result } = renderHook(() => useUncommittedFiles("t1", 1), { wrapper })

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

/** A checkout whose reads wait to be let go; each answers the files it held as it began. */
const slowCheckout = () => {
  const reads: { readonly finish: (fails?: boolean) => void }[] = []
  let files = 0
  server.use(
    http.get("*/api/traks/:id/changes", async () => {
      const answer = {
        at: "uncommitted",
        files: Array.from({ length: files }, (_, i) =>
          Object.assign({}, COUNTED.files[0], { path: `${String(i)}.ts` }),
        ),
      }
      const fails = await new Promise<boolean | undefined>((finish) => {
        reads.push({ finish })
      })
      return fails === true ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(answer)
    }),
  )
  return {
    reads,
    write: (count: number): void => {
      files = count
    },
  }
}

/** Long enough for a request that should not be sent to have been. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))

const useCount = (props: { readonly stamp: number | undefined }) =>
  useUncommittedFiles("t2", props.stamp)

const sharing = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const shared = ({ children }: { readonly children: ReactNode }): ReactNode => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return {
    client,
    open: (stamp: number | undefined) =>
      renderHook(useCount, { wrapper: shared, initialProps: { stamp } }),
  }
}

describe("one ask for one state of a trak", () => {
  it("sends one more read for every stamp that passes during a slow one, and ends on its count", async () => {
    const checkout = slowCheckout()
    checkout.write(1)
    const { result, rerender } = sharing().open(1)
    await waitFor(() => expect(checkout.reads).toHaveLength(1))

    for (const stamp of [2, 3, 4, 5]) rerender({ stamp })
    checkout.write(4)
    await settle()
    expect(checkout.reads).toHaveLength(1)

    checkout.reads[0]?.finish()
    await waitFor(() => expect(checkout.reads).toHaveLength(2))
    checkout.reads[1]?.finish()
    await waitFor(() => expect(result.current).toBe(4))
    await settle()
    expect(checkout.reads).toHaveLength(2)
  })

  it("sends one more read for sweeps during a slow one", async () => {
    const checkout = slowCheckout()
    checkout.write(1)
    const { client, open } = sharing()
    const { result } = open(1)
    await waitFor(() => expect(checkout.reads).toHaveLength(1))
    checkout.reads[0]?.finish()
    await waitFor(() => expect(result.current).toBe(1))

    const sweep = () => void client.invalidateQueries({ queryKey: queryKeys.changesOf("t2") })
    sweep()
    await waitFor(() => expect(checkout.reads).toHaveLength(2))
    checkout.write(3)
    sweep()
    sweep()
    await settle()
    expect(checkout.reads).toHaveLength(2)

    checkout.reads[1]?.finish()
    await waitFor(() => expect(checkout.reads).toHaveLength(3))
    checkout.reads[2]?.finish()
    await waitFor(() => expect(result.current).toBe(3))
    await settle()
    expect(checkout.reads).toHaveLength(3)
  })

  it("asks again after a read that failed, for the stamp that passed during it", async () => {
    const checkout = slowCheckout()
    checkout.write(2)
    const { result, rerender } = sharing().open(1)
    await waitFor(() => expect(checkout.reads).toHaveLength(1))
    rerender({ stamp: 2 })

    checkout.reads[0]?.finish(true)
    await waitFor(() => expect(checkout.reads).toHaveLength(2))
    checkout.reads[1]?.finish()
    await waitFor(() => expect(result.current).toBe(2))
  })

  it("asks nothing with no stamp, and a surface with an older stamp takes the newer answer", async () => {
    const { open } = sharing()
    const early = open(undefined)
    await settle()
    expect(asked).toHaveLength(0)

    early.rerender({ stamp: 7 })
    await waitFor(() => expect(early.result.current).toBe(5))
    const behind = open(6)
    expect(behind.result.current).toBe(5)
    await settle()
    expect(asked).toHaveLength(1)
  })
})
