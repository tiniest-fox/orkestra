/**
 * Tier 2: a change map's excerpt of a file the slice's summary deferred asks for that file's
 * lines and draws them, rather than drawing a card with nothing in it.
 */

import { HttpResponse, http } from "msw"
import { setupServer } from "msw/node"
import { cleanup, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { makeChanges, makeFileChange } from "../../../fixtures"
import ChangeExcerpt from "./ChangeExcerpt"

const asked: URL[] = []

const server = setupServer(
  http.get("*/api/traks/:id/changes", ({ request }) => {
    const url = new URL(request.url)
    asked.push(url)
    return HttpResponse.json(
      makeChanges({
        at: "3",
        files: url.searchParams.getAll("path").map((path) => makeFileChange({ path })),
      }),
    )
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

const excerpt = (file: ReturnType<typeof makeFileChange>) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ChangeExcerpt trak="trak-1" slice="3" file={file} gutter="pair" onOpen={() => undefined} />
  </QueryClientProvider>
)

describe("ChangeExcerpt", () => {
  it("draws a deferred file's lines once it has asked for them", async () => {
    render(excerpt(makeFileChange({ path: "src/later.ts", omitted: "deferred", hunks: [] })))

    expect(await screen.findByText("The whole change to this file")).toBeDefined()
    expect(screen.getByText("changes,")).toBeDefined()
    expect(asked.map((url) => url.searchParams.getAll("path"))).toEqual([["src/later.ts"]])
  })

  it("asks for nothing where the summary sent the lines", () => {
    render(excerpt(makeFileChange({ path: "src/first.ts" })))

    expect(screen.getByText("changes,")).toBeDefined()
    expect(asked).toEqual([])
  })
})
