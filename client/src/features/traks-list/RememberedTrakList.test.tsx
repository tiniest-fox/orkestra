/**
 * Tier 2: the live page saves what it drew, and the copy draws the same page with no
 * request. The slot that names the person is filled as a host's build fills it.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router"
import { setupServer } from "msw/node"
import { http, HttpResponse } from "msw"
import type { TrakListDto } from "@orkestra/shared/dto/trak"
import {
  makeAgent,
  makeChanges,
  makeCliUsage,
  makeGoal,
  makeHostedProcess,
  makeHostGit,
  makeListing,
  makeModels,
  makePullRequestSummary,
  makeTrak,
} from "../../fixtures"
import { clearTrakListCopies, readTrakListCopy } from "../../api/trakListCopy"
import type { TrakListCopy } from "../../api/trakListCopy"
import { queryKeys } from "../../queryCache"
import { routeTree } from "../../routes"
import type * as Slots from "../../slots"
import RememberedTrakList from "./RememberedTrakList"

const slot = vi.hoisted((): { person: string | undefined } => ({ person: undefined }))
vi.mock("../../slots", async (real) => ({
  ...(await real<typeof Slots>()),
  useSignedInPerson: () => slot.person,
}))

const LIST: TrakListDto = {
  traks: [
    makeTrak({ title: "Pick a queue", state: { _tag: "AwaitingProposal", gate: 1 } }),
    makeTrak({
      title: "Land the parser",
      state: { _tag: "Finished" },
      branch: "trak/parser",
      branchMoved: true,
    }),
    makeTrak({ title: "Write the docs", state: { _tag: "Finished" }, branchMoved: false }),
    makeTrak({
      title: "Try the runner",
      description: "Try the runner on a fresh machine",
      state: {
        _tag: "Failed",
        kind: "worktree",
        error: "no",
        runner: { kind: "limited", said: "no", file: "runner.sh", verb: "create", stderr: "no" },
      },
    }),
  ],
  archived: 4,
}

const asked: string[] = []
const server = setupServer(
  http.get("*/api/session", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/traks", () => HttpResponse.json(LIST)),
  http.get("*/api/git", () => HttpResponse.json(makeHostGit())),
  http.get("*/api/usage", () => HttpResponse.json({ clis: [makeCliUsage()] })),
  http.get("*/api/processes", () => HttpResponse.json({ processes: [makeHostedProcess()] })),
  http.get("*/api/goals", () =>
    HttpResponse.json({ goals: [makeGoal({ title: "Reach the beta" })] }),
  ),
  http.get("*/api/openers", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/agents", () => HttpResponse.json([makeAgent()])),
  http.get("*/api/models", () => HttpResponse.json(makeModels())),
  http.get("*/api/traks/:id/changes", () => HttpResponse.json(makeChanges({ files: [] }))),
  http.get("*/api/pull-requests", () =>
    HttpResponse.json(
      makeListing({
        entries: [{ branch: "trak/parser", pull: makePullRequestSummary({ state: "merged" }) }],
      }),
    ),
  ),
)
server.events.on("request:start", ({ request }) => {
  asked.push(request.url)
})

/** Past the save's one-second throttle, twice. */
const SLOW = { timeout: 3000 }

const HERE = "/"
const saved = (): TrakListCopy | undefined => readTrakListCopy(HERE, slot.person, Date.now())

const mountLive = (): QueryClient => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return client
}

/** The list and the bar at its foot, as text. */
const drawn = (): readonly (string | null)[] => [
  screen.getByRole("main").textContent,
  screen.getByRole("contentinfo").textContent,
]

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" })
})
beforeEach(() => {
  window.localStorage.clear()
  slot.person = "kit"
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
})
afterAll(() => {
  server.close()
})

/** The live page once every answer is in, and the copy that holds them all. */
const settled = async (): Promise<TrakListCopy> => {
  await settledClient()
  const copy = saved()
  if (copy === undefined) throw new Error("nothing saved")
  return copy
}

/** The live page once every answer is in and saved. */
const settledClient = async (): Promise<QueryClient> => {
  const client = mountLive()
  await screen.findByText("Merged")
  await waitFor(() => {
    const copy = saved()
    if (copy?.goals === undefined || copy.git === undefined || copy.pulls.length === 0)
      throw new Error("not all saved yet")
    if (copy.usage === undefined || copy.processes === undefined || copy.agents.length === 0)
      throw new Error("not all saved yet")
  })
  return client
}

describe("the remembered trak list", () => {
  it("draws what the live page drew, and asks for nothing", async () => {
    const copy = await settled()
    const live = drawn()
    expect(live[0]).toContain("Pick a queue")
    expect(live[0]).toContain("Reach the beta")
    cleanup()
    asked.length = 0

    render(
      <QueryClientProvider client={new QueryClient()}>
        <RememberedTrakList copy={copy} phone={false} />
      </QueryClientProvider>,
    )
    expect(drawn()).toEqual(live)
    // A request a mount sends goes out in an effect, and reaches the server a task later.
    await new Promise((done) => setTimeout(done, 50))
    expect(asked).toEqual([])
  })

  it("draws the dock and no strip on a phone", async () => {
    const copy = await settled()
    cleanup()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RememberedTrakList copy={copy} phone />
      </QueryClientProvider>,
    )
    expect(screen.getByRole("navigation", { name: "Start a trak" })).toBeInTheDocument()
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument()
  })
})

describe("what the live page keeps", () => {
  it("saves nothing while nobody is named", async () => {
    slot.person = undefined
    mountLive()
    await screen.findByText("Merged")
    await new Promise((done) => setTimeout(done, 1100))
    expect(Object.keys(window.localStorage)).toEqual([])
  })

  it.each([
    [
      "a change of person",
      () => {
        slot.person = "sam"
      },
    ],
    ["a clearing", clearTrakListCopies],
  ])("leaves the goals from before %s out until the engine gives them again", async (_, happen) => {
    const client = await settledClient()
    server.use(http.get("*/api/goals", () => new HttpResponse(null, { status: 503 })))
    await client.invalidateQueries({ queryKey: queryKeys.goals })
    happen()
    // The first answer draws the page for the new person, and only a later one is theirs.
    await client.invalidateQueries({ queryKey: queryKeys.traks })
    await new Promise((done) => setTimeout(done, 50))
    await client.invalidateQueries({ queryKey: queryKeys.traks })
    await waitFor(() => expect(saved()?.list.traks).toHaveLength(LIST.traks.length), SLOW)
    expect(screen.getByText("Reach the beta")).toBeInTheDocument()
    expect(saved()?.goals).toBeUndefined()

    server.resetHandlers()
    await client.invalidateQueries({ queryKey: queryKeys.goals })
    await waitFor(() => expect(saved()?.goals?.goals).toHaveLength(1), SLOW)
  })

  it("deletes its copy when the list is refused, and does not save the list it still holds", async () => {
    await settled()
    cleanup()
    const client = mountLive()
    await screen.findByText("Pick a queue")
    server.use(http.get("*/api/traks", () => new HttpResponse(null, { status: 401 })))
    await client.invalidateQueries({ queryKey: queryKeys.traks })
    await waitFor(() => expect(saved()).toBeUndefined())
    await client.invalidateQueries({ queryKey: queryKeys.git })
    await new Promise((done) => setTimeout(done, 1100))
    expect(saved()).toBeUndefined()
  })

  it("deletes its copy when the session is refused", async () => {
    await settled()
    cleanup()
    server.use(http.get("*/api/session", () => new HttpResponse(null, { status: 401 })))
    mountLive()
    await screen.findByLabelText("Passphrase")
    expect(saved()).toBeUndefined()
  })
})
