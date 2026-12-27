// Tier 2: a top goal whose pull request is open, or about to be — the done card that opens
// it, its own tab, the card for one closed without merging, and the goal's banner.
//
// Beside `GoalPage.test.tsx` rather than in it, on the same mount: every case here also
// answers for the goal's pull request.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router"
import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { setupServer } from "msw/node"
import type { GoalDetailDto, GoalListDto } from "@orkestra/shared/dto/goals"
import type { TrakListDto } from "@orkestra/shared/dto/trak"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { GoalDto, PullRequestDto, TrakAccessDto } from "../../api/types"
import {
  makeCliUsage,
  makeGoal,
  makeGoalDetail,
  makeHostGit,
  makeModels,
  makePullRequest,
  makePullRequestCheck,
  makeReview,
} from "../../fixtures"
import { routeTree } from "../../routes"

const alone: TrakAccessDto = { level: "owner", people: [], members: [] }

const listing: TrakListDto = { traks: [], archived: 0 }

const server = setupServer(
  http.get("*/api/session", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/git", () => HttpResponse.json(makeHostGit())),
  // The git bar's usage cell: never read.
  http.get("*/api/usage", () => HttpResponse.json({ clis: [makeCliUsage()] })),
  http.get("*/api/agents", () => HttpResponse.json([])),
  // The doors to a new trak ask which models their pages offer.
  http.get("*/api/models", () => HttpResponse.json(makeModels())),
  http.get("*/api/traks", () => HttpResponse.json(listing)),
  // The git bar's process cell asks the project checkout's processes on every mount.
  http.get("*/api/processes", () => HttpResponse.json({ processes: [] })),
  // Who is in the goal: an engine that serves one person, which draws nothing of sharing.
  http.get("*/api/goals/:id/access", () => HttpResponse.json(alone)),
  // The header asks which terminals and editors the machine has; none is the default.
  http.get("*/api/openers", () => new HttpResponse(null, { status: 204 })),
  // A landed trak's row asks the forge, which could not be asked by default.
  http.get("*/api/pull-requests", () =>
    HttpResponse.json({ _tag: "ForgeUnavailable", why: "gh: not authenticated" }),
  ),
)

beforeAll(() => {
  vi.stubGlobal("scrollTo", () => {})
  server.listen({ onUnhandledFrame: "error" })
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
})
afterAll(() => {
  server.close()
  vi.unstubAllGlobals()
})

const serving = (detail: GoalDetailDto, traks: TrakListDto = listing) => {
  const goals: GoalListDto = { goals: [detail.goal] }
  server.use(
    http.get("*/api/goals", () => HttpResponse.json(goals)),
    http.get(`*/api/goals/${detail.goal.id}`, () => HttpResponse.json(detail)),
    http.get("*/api/traks", () => HttpResponse.json(traks)),
  )
}

const renderAt = (path: string): void => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const URL = "https://github.com/o/r/pull/214"

type Pull = NonNullable<GoalDto["pull"]>

const read: NonNullable<Pull["read"]> = {
  number: 214,
  state: "open",
  merging: "clean",
  checks: "passed",
  isDraft: false,
  settled: true,
}

const conflicting = { read: { ...read, merging: "conflicting" as const } }

const liveTrak = (id: string, title: string) =>
  ({ id, title, mode: "smart", status: "live" }) as const

/** A top goal awaiting its merge, which `over` and `pull` change. */
const awaiting = (over: Partial<GoalDto> = {}, pull: Partial<Pull> = {}): GoalDto =>
  makeGoal({
    id: "g1",
    branch: "goal/search",
    state: { _tag: "AwaitingMerge" },
    pull: { url: URL, base: "main", read, fixing: [], ...pull },
    ...over,
  })

const found = (over: Parameters<typeof makePullRequest>[0] = {}) =>
  makePullRequest({ number: 214, url: URL, title: "Search across every trak", ...over })

const forgeSays = (pull: PullRequestDto) =>
  server.use(http.get("*/api/goals/:id/pull-request", () => HttpResponse.json(pull)))

/** Every body posted to `path` under the goal, each answered as taken. */
const taking = (path: string): unknown[] => {
  const sent: unknown[] = []
  server.use(
    http.post(`*/api/goals/g1/${path}`, async ({ request }) => {
      sent.push(await request.json())
      return HttpResponse.json({ id: "g1" }, { status: 202 })
    }),
  )
  return sent
}

const atDone = (over: Partial<GoalDto>, detail: Partial<GoalDetailDto> = {}) =>
  serving(
    makeGoalDetail({
      goal: makeGoal({
        id: "g1",
        state: { _tag: "AtGate", gate: "done" },
        offers: ["Confirm", "Chat"],
        done: "Every trak is found.",
        ...over,
      }),
      log: [{ _tag: "DoneProposed", call: "d1", summary: "ok" }],
      ...detail,
    }),
  )

const doneCard = () => screen.findByRole("region", { name: "Is the goal done?" })

describe("the done card of a top goal", () => {
  it("names both branches, and its press says it opens the pull request", async () => {
    atDone({ branch: "goal/search" }, { base: "main" })
    const sent = taking("act")
    renderAt("/goals/g1")
    const card = await doneCard()
    expect(within(card).getByText("goal/search → main")).toBeInTheDocument()
    expect(card).toHaveTextContent(
      "Confirm opens a pull request into main. The goal is done when it merges.",
    )
    await userEvent.click(
      within(card).getByRole("button", { name: "Confirm and open pull request" }),
    )
    await waitFor(() => expect(sent).toEqual([{ _tag: "Confirm" }]))
  })

  it("still says what the press does where git could not name the default branch", async () => {
    atDone({ branch: "goal/search" })
    renderAt("/goals/g1")
    const card = await doneCard()
    expect(card).toHaveTextContent("Confirm opens a pull request into the default branch.")
  })

  it("says nothing of a pull request for a goal with no goal branch", async () => {
    atDone({})
    renderAt("/goals/g1")
    const card = await doneCard()
    expect(within(card).getByRole("button", { name: "Confirm done" })).toBeInTheDocument()
    expect(card).not.toHaveTextContent("pull request")
  })
})

describe("the goal's Pull request tab", () => {
  it("keeps the Merge press and takes no message while the composer waits on the owner", async () => {
    const atOwner = awaiting({ state: { _tag: "AtGate", gate: "owner" }, offers: [] }, conflicting)
    serving(makeGoalDetail({ goal: atOwner }))
    forgeSays(found({ mergeVerdict: { _tag: "Blocked", holds: [{ cause: "conflicting" }] } }))
    renderAt("/goals/g1")
    await userEvent.click(await screen.findByRole("button", { name: /^Pull request/ }))
    expect(await screen.findByText("The composer is waiting on the goal's owner.")).toBeVisible()
    expect(screen.getByRole("button", { name: /^Merge pull request/ })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Send to the composer" })).toBeNull()
  })

  it("is absent until the pull request is opened", async () => {
    serving(makeGoalDetail({ goal: makeGoal({ id: "g1", branch: "goal/search" }) }))
    renderAt("/goals/g1")
    await screen.findByRole("button", { name: /^Chat/ })
    expect(screen.queryByRole("button", { name: /^Pull request/ })).toBeNull()
  })

  it("opens first, with the link, the checks and the review, and owes the merge", async () => {
    serving(makeGoalDetail({ goal: awaiting() }))
    forgeSays(
      found({
        rollup: "passed",
        checks: [makePullRequestCheck({ verdict: "passed" })],
        reviews: [makeReview({ who: "dana", verdict: "approved" })],
      }),
    )
    renderAt("/goals/g1")
    expect(await screen.findByRole("button", { name: "Pull request · 1" })).toHaveAttribute(
      "aria-current",
    )
    expect(await screen.findByText("The goal's work can go into main.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /#214/ })).toHaveAttribute("href", URL)
    expect(screen.getByText("Merging")).toBeInTheDocument()
    expect(screen.getByText("Checks")).toBeInTheDocument()
    expect(screen.getByText("Review")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Archive/ })).toBeNull()
    expect(screen.queryByRole("switch")).toBeNull()
  })

  it("merges by the picked method, once the confirmation has named the running traks", async () => {
    serving(makeGoalDetail({ goal: awaiting({ traks: [liveTrak("t1", "Write the docs")] }) }))
    forgeSays(found({ mergeMethods: ["squash", "merge"] }))
    const sent = taking("merge-pull-request")
    renderAt("/goals/g1")
    await userEvent.click(await screen.findByRole("button", { name: "Merge method" }))
    await userEvent.click(screen.getByRole("menuitemradio", { name: /merge commit/i }))
    await userEvent.click(screen.getByRole("button", { name: /^Merge pull request/ }))
    const dialog = screen.getByRole("dialog", { name: /#214\?/ })
    expect(dialog).toHaveTextContent("The goal is then done, and its checkout is removed.")
    expect(dialog).toHaveTextContent(
      "“Write the docs” still runs, and its work will miss this merge.",
    )
    expect(sent).toEqual([])
    await userEvent.click(within(dialog).getByRole("button", { name: /^Merge/ }))
    await waitFor(() => expect(sent).toEqual([{ method: "merge" }]))
  })

  it("draws GitHub's own words for a merge it refused", async () => {
    serving(makeGoalDetail({ goal: awaiting() }))
    forgeSays(found({ mergeMethods: ["merge"] }))
    const line = "GraphQL: Resource not accessible by personal access token (mergePullRequest)"
    server.use(
      http.post("*/api/goals/g1/merge-pull-request", () =>
        HttpResponse.json(
          {
            _tag: "PullNotMerged",
            why: `gh exited 1: ${line}`,
            github: { write: "merge", ref: "#214", tool: "gh", lines: [line] },
          },
          { status: 409 },
        ),
      ),
    )
    renderAt("/goals/g1")
    await userEvent.click(await screen.findByRole("button", { name: /^Merge pull request/ }))
    await userEvent.click(
      within(screen.getByRole("dialog", { name: /#214/ })).getByRole("button", { name: /^Merge/ }),
    )
    expect(await screen.findByRole("alert")).toHaveTextContent(line)
  })
})

describe("a pull request that cannot merge, and who may press", () => {
  it("keeps Merge off with GitHub's reason, and names the trak on the conflict", async () => {
    serving(
      makeGoalDetail({
        goal: awaiting(
          { traks: [liveTrak("t1", "Resolve the conflict")] },
          { ...conflicting, fixing: ["t1"] },
        ),
      }),
    )
    forgeSays(
      found({
        merging: "conflicting",
        mergeMethods: ["merge"],
        mergeVerdict: { _tag: "Blocked", holds: [{ cause: "conflicting" }] },
      }),
    )
    renderAt("/goals/g1")
    expect(
      await screen.findByText("main has changes that conflict with this branch."),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /^Merge pull request/ })).toBeDisabled()
    expect(screen.getByText("This branch has conflicts that must be resolved.")).toBeInTheDocument()
    const fixing = screen.getByRole("list", { name: "Fixing the pull request" })
    expect(within(fixing).getByText("Resolve the conflict")).toBeInTheDocument()
    // Something is working on it, so the tab owes nothing.
    expect(screen.getByRole("button", { name: "Pull request" })).toBeInTheDocument()
  })

  it("sends what is ticked to the composer with the sentence, and opens Chat", async () => {
    serving(makeGoalDetail({ goal: awaiting() }))
    forgeSays(
      found({ rollup: "failed", checks: [makePullRequestCheck({ name: "e2e", url: URL })] }),
    )
    const sent = taking("act")
    renderAt("/goals/g1")
    await userEvent.click(await screen.findByRole("checkbox", { name: "e2e — failing" }))
    await userEvent.type(screen.getByRole("textbox", { name: "What next?" }), "Fix this one")
    await userEvent.click(screen.getByRole("button", { name: "Send to the composer" }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toHaveProperty("_tag", "Chat")
    expect(sent[0]).toHaveProperty("message", expect.stringMatching(/^Fix this one[^]*e2e/))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Chat" })).toHaveAttribute("aria-current"),
    )
  })

  it("draws the link alone where GitHub could not be asked", async () => {
    serving(makeGoalDetail({ goal: awaiting() }))
    forgeSays({ _tag: "ForgeUnavailable", why: "gh: not authenticated" })
    renderAt("/goals/g1")
    expect(
      await screen.findByRole("link", { name: /Open the pull request on GitHub/ }),
    ).toHaveAttribute("href", URL)
    expect(screen.queryByRole("button", { name: /^Merge/ })).toBeNull()
  })

  it("gives a watcher the pull request with nothing to press or tick", async () => {
    serving(makeGoalDetail({ goal: awaiting({ offers: ["Chat"] }) }))
    server.use(
      http.get("*/api/goals/:id/access", () =>
        HttpResponse.json({ level: "watch", people: [], members: [] } satisfies TrakAccessDto),
      ),
    )
    forgeSays(found({ checks: [makePullRequestCheck({ name: "e2e" })] }))
    renderAt("/goals/g1")
    expect(await screen.findByText("Checks")).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull())
    expect(screen.queryByRole("button", { name: /^Merge/ })).toBeNull()
    expect(screen.queryByRole("checkbox")).toBeNull()
  })

  it("leaves a merged goal open on Traks, headed by what merged", async () => {
    serving(
      makeGoalDetail({
        goal: makeGoal({ id: "g1", state: { _tag: "Done" }, offers: [], done: "All found." }),
        log: [
          { _tag: "GoalPullOpened", url: URL, base: "main" },
          { _tag: "GoalPullMerged", url: URL },
        ],
      }),
    )
    renderAt("/goals/g1")
    expect(await screen.findByText(/#214 merged into main$/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Traks" })).toHaveAttribute("aria-current")
    expect(screen.queryByRole("button", { name: /^Pull request/ })).toBeNull()
  })
})

const closedCard = () =>
  screen.findByRole("region", { name: "The pull request was closed without merging" })

describe("a pull request closed without merging", () => {
  const closed = awaiting({
    state: { _tag: "AtGate", gate: "closed" },
    offers: ["Reopen", "Chat"],
  })

  it("says so on its own tab, and Open it again asks the engine to", async () => {
    serving(makeGoalDetail({ goal: closed }))
    const sent = taking("act")
    renderAt("/goals/g1")
    expect(await closedCard()).toHaveTextContent(
      "The goal is not done. Its work is still on goal/search.",
    )
    expect(screen.getByRole("button", { name: "Pull request · 1" })).toHaveAttribute("aria-current")
    await userEvent.click(within(await closedCard()).getByRole("button", { name: "Open it again" }))
    await waitFor(() => expect(sent).toEqual([{ _tag: "Reopen" }]))
  })

  it("opens Chat to message the composer, and asks before it drops the goal", async () => {
    serving(makeGoalDetail({ goal: closed }))
    const dropped = taking("drop")
    renderAt("/goals/g1")
    await userEvent.click(within(await closedCard()).getByRole("button", { name: "Drop the goal" }))
    expect(within(await closedCard()).queryByRole("button", { name: "Open it again" })).toBeNull()
    expect(dropped).toEqual([])
    await userEvent.click(within(await closedCard()).getByRole("button", { name: "Cancel" }))
    await userEvent.click(
      within(await closedCard()).getByRole("button", { name: "Message the composer" }),
    )
    expect(screen.getByRole("textbox", { name: "Message the composer" })).toBeInTheDocument()
  })
})

describe("the banner of a goal awaiting its merge", () => {
  const running = { read: { ...read, checks: "running" as const, settled: undefined } }

  it.each([
    ["checks run", awaiting({}, running), "Checks are running on #214"],
    ["it can merge", awaiting(), "Merge #214 into main"],
    [
      "a trak is on the conflict",
      awaiting({ traks: [liveTrak("t1", "Fix")] }, { ...conflicting, fixing: ["t1"] }),
      "A trak is fixing a conflict with main",
    ],
    [
      "it was closed",
      awaiting({ state: { _tag: "AtGate", gate: "closed" } }),
      "Decide what happens to #214",
    ],
  ])("says so where %s", async (_when, goal, line) => {
    serving(makeGoalDetail({ goal }))
    renderAt("/")
    await screen.findByRole("link", { name: /^Goal: Search/ })
    expect(screen.getByText(line)).toBeInTheDocument()
  })
})
