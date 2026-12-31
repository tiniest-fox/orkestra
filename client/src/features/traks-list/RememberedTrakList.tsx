/**
 * The trak list page drawn from a saved copy (`api/trakListCopy.ts`), for a host's page to
 * show while the project's engine starts. The same bar and view the live page draws, handed
 * what the copy holds and presses that do nothing, so drawing it sends no request. On a phone
 * there is no bar, since the host's page draws its own header there.
 *
 * **It only draws.** The caller makes it `inert`, greys it and stops its animations.
 *
 * **It brings a router and a query client of its own**, because a row's title is a `Link`, a
 * row's Archive press reads a client, and a page this is drawn on may have neither. The
 * history is in memory, so nothing here can move the page's address.
 */

import { useState, type ReactNode } from "react"
import {
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { TrakListCopy } from "../../api/trakListCopy"
import AppBar from "../../components/AppBar"
import BarDoors from "../../components/BarDoors"
import { stillView } from "./git/gitView"
import type { GitBar } from "./git/useGitBar"
import type { ProjectProcesses } from "./processes/useProjectProcesses"
import { forgeBranches, rungsOf } from "./pullRung"
import TraksListView from "./TraksListView"
import { askedBranches } from "./useForgeListing"

const still = (): void => {}

const gitOf = (git: TrakListCopy["git"]): GitBar => ({
  view: git === undefined ? undefined : stillView(git),
  unread: false,
  press: still,
  fix: still,
  dismiss: still,
  pulled: undefined,
  dismissPulled: still,
})

const processesOf = (processes: TrakListCopy["processes"]): ProjectProcesses => ({
  processes,
  presses: { press: still, starting: undefined, stopping: undefined, said: undefined },
  origins: undefined,
})

const memoryRouter = () =>
  createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() })

const RememberedTrakList = ({
  copy,
  phone,
}: {
  readonly copy: TrakListCopy
  readonly phone: boolean
}): ReactNode => {
  const [router] = useState(memoryRouter)
  const [client] = useState(() => new QueryClient())
  const { traks } = copy.list
  const memory = new Map(copy.pulls.map(({ branch, pull, at }) => [branch, { pull, at }]))
  return (
    <QueryClientProvider client={client}>
      <RouterContextProvider router={router}>
        {!phone && (
          <AppBar
            action={<BarDoors phone={false} onSearch={still} off={undefined} early={undefined} />}
          />
        )}
        <TraksListView
          phone={phone}
          list={copy.list}
          error={null}
          onRetry={still}
          goals={copy.goals}
          dismissal={{ dismiss: still, dismissing: undefined }}
          agents={copy.agents}
          rungs={rungsOf(traks, copy.forge, askedBranches(forgeBranches(traks)), memory)}
          files={new Map(copy.files)}
          git={gitOf(copy.git)}
          processes={processesOf(copy.processes)}
          usage={copy.usage}
          browser={{ open: false, toggle: still }}
          off={{ trak: undefined }}
          early={undefined}
          failed={undefined}
          stacked={false}
          rail={false}
          openTrak={undefined}
          openGoal={undefined}
        />
      </RouterContextProvider>
    </QueryClientProvider>
  )
}

export default RememberedTrakList
