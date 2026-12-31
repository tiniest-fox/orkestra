/**
 * Every live trak in `.orkestra/.database/traks/`, one row each, polled while anyone is
 * looking. The row says what the trak is, what it is doing, and what is waiting on
 * you — see `TrakRow`, which owns the whole of how one is drawn. The archived ones
 * arrive as a count and draw as one, under a header that does not open.
 *
 * The four states a polled screen has (`client-style`) are drawn by `TraksListView`,
 * which this hands every answer to, and they are
 * branched **on `data === undefined` first, never on `isError` first**: TanStack keeps
 * the last data while a background refetch is failing, so leading with the error would
 * blank a working list every time a laptop sleeps.
 *
 * **A list, not a table.** It was a `<table>` while a row was three columns of the
 * same shape; a row is now a chip, a stack of up to three lines, and a slot holding
 * either a link or a log line, and the columns were the thing being got rid of. `<ul>`
 * and `<li>` still carry roles the tests find it by, which was the reason the table
 * was worth having.
 *
 * **Full bleed, and no heading**, because the app bar above it names the app: a card
 * centred in a measure says "this list is a document" while the chrome says the
 * opposite, and an `<h1>Traks</h1>` under a bar naming the app is the app's name twice.
 * The rows carry their own padding, so the page has none — and the three states that
 * are not a list are `EmptyState`, which draws the shape of the rows that are missing
 * and carries its own gutter.
 *
 * **Grouped, not flat.** `TrakSections` owns what the rows are divided into and what
 * order they run in — thirteen sections, top to bottom by what is owed, and inside each one
 * the trak a person touched most recently first.
 *
 * A spawn is one row, not one per piece: `asTree` gathers the children still out onto
 * their parent's band, and the pieces that have been folded back in leave the list
 * altogether. **The group moves as one**, into the furthest-up section any member is in,
 * so a piece never appears as a row divorced from its parent — the sole exception being
 * a piece whose parent the list does not hold at all.
 *
 * **Until the engine answers, each part may be drawn from what a host handed over** —
 * `useEarlyPage`. Every part is the query's own answer, or else the handed one, and what is
 * asked about or saved comes from the engine's answers alone: a handed list can name traks
 * that are gone.
 *
 * **The second read is the forge's, and it is one query for the whole page.** Every
 * finished row's branch goes up in one question and comes back in a single answer, and
 * `rungsOf` matches the two by branch — so what a row says about its pull request costs
 * nothing per row. It used to be a fan-out, one call per finished trak per poll over a
 * pile nothing archives; `useForgeListing` carries what that cost and why it is gone.
 * Nothing about it crosses `GET /api/traks`, which stays a read that costs no I/O.
 *
 * **A forge that could not be asked is drawn on the rows it bears on, not as a failure
 * over the page.** It is an ordinary answer — no `gh`, no login, no remote, a network
 * that is down — and the rows it stops us classifying say so themselves, under *Finished*.
 * A strip above the list would be a notice about somebody's tooling over work that is
 * perfectly fine, and the rows would still be claiming what they could not know.
 */

import type { ReactNode } from "react"
import { useNavigate, useRouterState } from "@tanstack/react-router"
import { useUsage } from "./git/useUsage"
import { stillView } from "./git/gitView"
import { useGitBar } from "./git/useGitBar"
import { useProjectProcesses } from "./processes/useProjectProcesses"
import EarlyOutlet from "./EarlyOutlet"
import ProjectTools from "./ProjectTools"
import { useProjectTools } from "./useProjectTools"
import { forgeBranches, rungsOf } from "./pullRung"
import PushOffer from "./PushOffer"
import TraksListView from "./TraksListView"
import { askedBranches, listingOf, useForgeListing } from "./useForgeListing"
import { useSaveTrakList } from "./useSaveTrakList"
import { drawnFrom } from "./handed"
import { useStepFiles } from "./useStepFiles"
import { useTraks } from "./useTraks"
import { useGoals } from "./useGoals"
import { useDismissGoal } from "./useDismissGoal"
import { useAgents } from "../../hooks/useAgents"
import { useEarlyControls, useEarlyPage } from "../../hooks/useEarlyPage"
import { useForgeMemory } from "../../hooks/useForgeMemory"
import { useStartDoors } from "../../hooks/useStartDoors"
import { useDrawerOnly, useOpenTrak } from "../../hooks/useHostFrame"
import { usePhone } from "../../hooks/usePhone"
import { useWideDrawer } from "../../hooks/useWideDrawer"

const TraksList = ({ opened }: { readonly opened: string | undefined }): ReactNode => {
  const { data, dataUpdatedAt, error, refetch } = useTraks()
  // The breakpoint, read once here and passed down as a prop: the views stay views, and
  // the tier-2 tests — where `matchMedia` does not exist — get the desktop layout they
  // are written against.
  const phone = usePhone()
  // Whether anything is open in the outlet. Every route under the shell but the index is
  // a drawer over the right of the list, so a band abreast would run under it; the rows
  // stack their pieces while one is open. Read off the location rather than off a route
  // id, because the drawers are three routes today and the index is the one that is not.
  const stacked = useRouterState({ select: (s) => s.location.pathname !== "/" })
  // A trak drawn with its side panel leaves the list its first 48px, and the section
  // headers become the index rail's counts — the trak page holds the flag while it does.
  const rail = useWideDrawer()
  // Unconditional, and its absence is never a state of this screen: the library answers
  // once and cheaply, and a row whose mark cannot be resolved draws the fallback rather
  // than nothing. Held above the early returns because a hook cannot be called after one.
  const agents = useAgents()
  // One call for the whole page, whatever is on it, and none at all where nothing on it
  // has run its plan out. Asked here rather than inside a row for a second reason as well:
  // a row can be under a shut lid, and a query with no observer stops asking — a per-row
  // hook would unmount the moment its answer moved its row under a closed one, and put it
  // back fifteen seconds later.
  const asked = askedBranches(forgeBranches(data?.traks ?? []))
  const forge = useForgeListing(asked)
  // What the forge last said about these branches, from before this page was loaded. It
  // costs no call — it is the answers already in the cache, read by branch rather than by
  // the question they were asked under, which is what makes a restored one reachable after
  // a trak has finished and moved the question. Beside it, each working row's uncommitted
  // file count, asked here for the forge's reason — `useStepFiles`.
  const [memory, files] = [useForgeMemory(), useStepFiles(data?.traks ?? [])]
  // The project checkout's git, polled — which is also what fetches it every five minutes.
  // *Resolve in a Trak* starts nothing: it opens the New Trak page with the engine's
  // request for the merge in the field, and the person starts the trak there.
  const navigate = useNavigate()
  const git = useGitBar((description) => {
    void navigate({ to: "/traks/new", state: { description } })
  })
  const processes = useProjectProcesses()
  const usage = useUsage()
  const tools = useProjectTools()
  // Every goal the person has not dismissed, going or at rest, and the way to start a new
  // one. Its own query, so a list that failed to load still shows them, and goals that
  // failed to load hide nothing of the list. The stack waits for the answer, so the door
  // never flashes over a goal about to be drawn.
  const goals = useGoals()
  const dismissal = useDismissGoal()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const open = pathname.startsWith("/goals/")
    ? decodeURIComponent(pathname.slice("/goals/".length))
    : undefined
  // Whether a host has turned the door to a new trak off. The dock, the git bar's Resolve in
  // a Trak, `NothingOpen` and the empty list below all read the one answer the app bar does.
  const off = { trak: useStartDoors().trak.off }

  const library = agents.data ?? []

  // What a host's page draws while this project's engine starts: the answers above, as they
  // stand. An answer the list gains is added here, or the remembered list draws without it.
  // One that differs by who asks is asked through `useAskedAs`, and checked in the save.
  useSaveTrakList(
    dataUpdatedAt,
    error,
    data === undefined
      ? undefined
      : {
          list: data,
          goals: goals.data,
          agents: library,
          forge: listingOf(forge.data, asked),
          pulls: asked.flatMap((branch) => {
            const said = memory.get(branch)
            return said === undefined ? [] : [{ branch, ...said }]
          }),
          files: [...files],
          git: git.status,
          usage,
          processes: processes.processes,
        },
  )

  // What the page draws, which is the answers above wherever there is one.
  const early = useEarlyPage()
  const handed = early?.handed
  const unready = early === undefined || early.stand === "ready" ? undefined : early.name
  const drawn = drawnFrom({ list: data, forge: forge.data, memory, files }, handed)
  const list = drawn.list
  const marks = agents.data ?? handed?.agents ?? []
  const view = git.view ?? (handed?.git && stillView(handed.git))

  return (
    <TraksListView
      phone={phone}
      list={list}
      error={error}
      onRetry={() => void refetch()}
      goals={goals.data ?? handed?.goals}
      dismissal={dismissal}
      agents={marks}
      rungs={rungsOf(list?.traks ?? [], drawn.forge, drawn.asked, drawn.memory)}
      files={drawn.files}
      git={{ ...git, view }}
      processes={{ ...processes, processes: processes.processes ?? handed?.processes }}
      usage={usage ?? handed?.usage}
      browser={tools.browser}
      off={off}
      early={useEarlyControls()}
      // With a drawer open the failure is said in it instead, since it covers this one.
      failed={
        early?.stand !== "failed" || stacked
          ? undefined
          : { name: early.name, reason: early.failure?.reason, output: early.failure?.output }
      }
      stacked={stacked}
      rail={rail}
      openTrak={opened}
      openGoal={open}
      // It decides for itself whether there is anything to ask, once there is an engine to
      // subscribe with.
      offer={unready === undefined && <PushOffer />}
      drawer={<EarlyOutlet />}
      tools={
        <ProjectTools
          tools={tools}
          phone={phone}
          traks={list?.traks ?? []}
          archived={list?.archived ?? 0}
          agents={marks}
          branch={view?.head}
          unready={unready}
        />
      }
    />
  )
}

/**
 * The list — or, where a host's page shows this frame's drawer alone, the drawer and
 * nothing behind it: no list, no git bar, no tools, and none of their reads.
 */
const TraksListPage = (): ReactNode => {
  // The trak in the drawer, whose row is marked open.
  const opened = useOpenTrak()
  return useDrawerOnly() ? <EarlyOutlet /> : <TraksList opened={opened} />
}

export default TraksListPage
