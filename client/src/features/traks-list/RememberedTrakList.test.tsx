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
import type { GoalListDto } from "@orkestra/shared/dto/goals"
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

const DISMISSED = makeGoal({ title: "Put away", dismissed: true })
const GOALS: GoalListDto = {
  goals: [
    makeGoal({ title: "Reach the beta" }),
    DISMISSED,
    makeGoal({ title: "Outlive its parent", parent: { id: DISMISSED.id, title: "Put away" } }),
  ],
}

const asked: string[] = []
const server = setupServer(
  http.get("*/api/session", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/traks", () => HttpResponse.json(LIST)),
  http.get("*/api/git", () => HttpResponse.json(makeHostGit())),
  http.get("*/api/usage", () => HttpResponse.json({ clis: [makeCliUsage()] })),
  http.get("*/api/processes", () => HttpResponse.json({ processes: [makeHostedProcess()] })),
  http.get("*/api/goals", () => HttpResponse.json(GOALS)),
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

const mountLive = (
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
): QueryClient => {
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

/** This project's copy as it is written, whoever's it is. */
const stored = (): string => window.localStorage.getItem("orkestra_trak_list") ?? ""

/** Longer than the save's throttle, so whatever was going to be written has been. */
const quiet = (): Promise<unknown> => new Promise((done) => setTimeout(done, 1200))

/** Reads the list again until the page has drawn, and asked, as whoever is named now. */
const askAgain = async (client: QueryClient): Promise<void> => {
  await client.invalidateQueries({ queryKey: queryKeys.traks })
  await new Promise((done) => setTimeout(done, 50))
  await client.invalidateQueries({ queryKey: queryKeys.traks })
}

const refuse = (path: "traks" | "goals"): void => {
  server.use(http.get(`*/api/${path}`, () => new HttpResponse(null, { status: 503 })))
}

/** Asks for `path` again and holds the answer, until the function this gives is called. */
const inFlight = async (
  client: QueryClient,
  path: "traks" | "goals",
  answer: TrakListDto | GoalListDto,
): Promise<() => void> => {
  const { promise: held, resolve: release } = Promise.withResolvers<void>()
  server.use(
    http.get(
      `*/api/${path}`,
      async () => {
        await held
        return HttpResponse.json(answer)
      },
      { once: true },
    ),
  )
  asked.length = 0
  void client.invalidateQueries({ queryKey: queryKeys[path] })
  await waitFor(() => expect(asked.some((url) => url.endsWith(`/api/${path}`))).toBe(true))
  return release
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
  vi.restoreAllMocks()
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

const toSam = (): void => {
  slot.person = "sam"
}

const CHANGES: readonly (readonly [string, () => void])[] = [
  ["a change of person", toSam],
  ["a clearing", clearTrakListCopies],
]

const CLOCK_BACK = [
  "a change of person after the clock was set back",
  () => {
    // An hour behind and still running: a frozen clock would give every answer one time.
    const behind = Date.now() - 3_600_000 - performance.now()
    vi.spyOn(Date, "now").mockImplementation(() => Math.floor(behind + performance.now()))
    toSam()
  },
] as const

/** The live page with its answers drawn, and its first save still to come. */
const loaded = async (): Promise<QueryClient> => {
  const client = mountLive()
  await screen.findByText("Merged")
  await screen.findByText("Reach the beta")
  return client
}

describe("the remembered trak list", () => {
  it("draws what the live page drew, and asks for nothing", async () => {
    const copy = await settled()
    const live = drawn()
    expect(live[0]).toContain("Pick a queue")
    expect(live[0]).toContain("Reach the beta")
    expect(live[0]).toContain("Outlive its parent")
    expect(stored()).not.toContain("Put away")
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

describe("answers held from before", () => {
  it.each([...CHANGES, CLOCK_BACK])("leaves out goals held since before %s", async (_, happen) => {
    const client = await loaded()
    refuse("goals")
    happen()
    await askAgain(client)
    await waitFor(() => expect(saved()?.list.traks).toHaveLength(LIST.traks.length), SLOW)
    expect(screen.getByText("Reach the beta")).toBeInTheDocument()
    expect(saved()?.goals).toBeUndefined()

    server.resetHandlers()
    await client.invalidateQueries({ queryKey: queryKeys.goals })
    // Goals that read the same as before redraw nothing, so the list's next answer saves them.
    await client.invalidateQueries({ queryKey: queryKeys.traks })
    await waitFor(() => expect(saved()?.goals?.goals).toHaveLength(2), SLOW)
  })

  it.each([...CHANGES, CLOCK_BACK])(
    "does not save a list held since before %s",
    async (_, happen) => {
      const client = await loaded()
      refuse("traks")
      happen()
      await askAgain(client)
      await client.invalidateQueries({ queryKey: queryKeys.goals })
      await quiet()
      expect(screen.getByText("Pick a queue")).toBeInTheDocument()
      expect(stored()).toBe("")
    },
  )
})

describe("answers asked for before", () => {
  it.each(CHANGES)("leaves out goals asked for before %s", async (_, happen) => {
    const client = await loaded()
    const release = await inFlight(client, "goals", {
      goals: [makeGoal({ title: "Asked before" })],
    })
    happen()
    await askAgain(client)
    release()
    await screen.findByText("Asked before")
    await quiet()
    expect(saved()?.list.traks).toHaveLength(LIST.traks.length)
    expect(saved()?.goals).toBeUndefined()
  })

  it.each(CHANGES)("does not save a list asked for before %s", async (_, happen) => {
    const client = await loaded()
    const before = { traks: [makeTrak({ title: "Asked before" })], archived: 0 }
    const release = await inFlight(client, "traks", before)
    happen()
    release()
    await screen.findByText("Asked before")
    await quiet()
    expect(stored()).toBe("")

    await askAgain(client)
    await waitFor(() => expect(saved()?.list.traks).toHaveLength(LIST.traks.length), SLOW)
  })

  it.each(["traks", "goals"] as const)(
    "does not save %s held since before the person changed with the list unmounted",
    async (path) => {
      const client = await loaded()
      cleanup()
      toSam()
      refuse(path)
      mountLive(client)
      await screen.findByText("Reach the beta")
      await quiet()
      expect(saved()?.goals).toBeUndefined()
      expect(saved()?.list.traks.length).toBe(path === "traks" ? undefined : LIST.traks.length)
    },
  )

  it("does not save answers asked for while nobody was named", async () => {
    slot.person = undefined
    const client = mountLive()
    await screen.findByText("Merged")
    slot.person = "kit"
    refuse("traks")
    await askAgain(client)
    await quiet()
    expect(stored()).toBe("")
  })
})

describe("the pull request listing it keeps", () => {
  it("saves no pull request listing for a list with nothing to ask the forge", async () => {
    const client = await loaded()
    toSam()
    const traks = [makeTrak({ title: "Sam's own" })]
    server.use(http.get("*/api/traks", () => HttpResponse.json({ traks, archived: 0 })))
    await askAgain(client)
    await waitFor(() => expect(saved()?.list.traks).toHaveLength(1), SLOW)
    expect(saved()?.forge).toBeUndefined()
    expect(stored()).not.toContain("trak/parser")
  })

  it("saves the pull requests of this list's branches alone", async () => {
    const client = await loaded()
    toSam()
    const state = { _tag: "Finished" } as const
    const traks = [makeTrak({ title: "Sam's own", state, branch: "trak/sam", branchMoved: true })]
    // The forge does not answer the new question, so the page still holds the last answer.
    server.use(
      http.get("*/api/traks", () => HttpResponse.json({ traks, archived: 0 })),
      http.get("*/api/pull-requests", () => new HttpResponse(null, { status: 503 })),
    )
    await askAgain(client)
    await waitFor(() => expect(saved()?.list.traks).toHaveLength(1), SLOW)
    expect(stored()).not.toContain("trak/parser")
  })
})
