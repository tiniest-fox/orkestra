/**
 * The trak list page as it is drawn, from answers its caller already holds. `TraksListPage`
 * reads them from the engine, or from the lists a host handed over until the engine answers;
 * `RememberedTrakList` reads them from a saved copy.
 *
 * **Nothing under this file asks for anything.** A read added to a row or to the git bar
 * would be sent by a page drawing a copy, whose engine is stopped: it goes in
 * `TraksListPage`, and arrives here as a prop.
 */

import type { ReactNode } from "react"
import { Unplug } from "lucide-react"
import type { CliUsageDto, GoalListDto, TrakListDto } from "../../api/types"
import type { EarlyControls } from "../../format/early"
import type { AgentMark } from "../../format/glyph"
import Button from "../../components/Button"
import EmptyState from "../../components/EmptyState"
import StartFailedPanel from "../../components/StartFailedPanel"
import type { DoorsOff } from "../../hooks/useStartDoors"
import GitDock from "./git/GitDock"
import GitStrip from "./git/GitStrip"
import type { GitBar } from "./git/useGitBar"
import GoalStack from "./GoalStack"
import NoTraks from "./NoTraks"
import type { ProjectProcesses } from "./processes/useProjectProcesses"
import type { Rungs } from "./pullRung"
import TrakSections from "./TrakSections"
import type { GoalDismiss } from "./useDismissGoal"

export interface TraksListViewProps {
  readonly phone: boolean
  /** The list as last read; `undefined` before the first answer. */
  readonly list: TrakListDto | undefined
  /** Why the last read of the list failed, or `null`. */
  readonly error: Error | null
  readonly onRetry: () => void
  /** Every goal, or `undefined` while the goals have not answered, which draws no stack. */
  readonly goals: GoalListDto | undefined
  readonly dismissal: GoalDismiss
  readonly agents: readonly AgentMark[]
  /** What the forge says about the finished branches, by trak id — `rungsOf`. */
  readonly rungs: Rungs
  /** Each checkout's uncommitted file count, by trak id. */
  readonly files: ReadonlyMap<string, number>
  readonly git: GitBar
  readonly processes: ProjectProcesses
  /** Each CLI's plan usage, `undefined` until the first answer. */
  readonly usage: readonly CliUsageDto[] | undefined
  /** Whether the Files panel is open, and the press that opens or shuts it. */
  readonly browser: { readonly open: boolean; readonly toggle: () => void }
  /** Whether a host has turned the door to a new trak off — the dock's and Resolve in a Trak. */
  readonly off: DoorsOff
  /** Which controls still wait for the engine's own answer; `undefined` on an ordinary page. */
  readonly early: EarlyControls | undefined
  /** The engine this page waits for did not start; absent where another surface says so. */
  readonly failed:
    | {
        readonly name: string
        readonly reason: string | undefined
        readonly output: string | undefined
      }
    | undefined
  /** A drawer is open over the list, so the rows stack their pieces. */
  readonly stacked: boolean
  /** A wide drawer leaves the list its first 48px, so every header draws as a count. */
  readonly rail: boolean
  /** The trak open in the drawer, whose row is marked open. */
  readonly openTrak: string | undefined
  /** The goal open in the drawer. */
  readonly openGoal: string | undefined
  /** The ask-once notification band, over the list in every one of its states. */
  readonly offer?: ReactNode
  /** The drawer the route opens, between the list and the strip. */
  readonly drawer?: ReactNode
  /** The file browser and the palette, drawn over everything. */
  readonly tools?: ReactNode
}

/** The list in whichever of its states it is in, under the goals. */
const Rows = ({
  phone,
  list,
  error,
  onRetry,
  agents,
  rungs,
  files,
  off,
  early,
  stacked,
  rail,
  openTrak,
}: TraksListViewProps): ReactNode => {
  if (list === undefined) {
    if (error === null) return <EmptyState loading />
    return (
      <EmptyState
        tone="bad"
        icon={Unplug}
        title="Could not reach the engine"
        action={<Button onClick={onRetry}>Try again</Button>}
      >
        {error.message}. The engine serves this list, so nothing here is current until it answers —
        is `pnpm serve` running?
      </EmptyState>
    )
  }

  // Nothing live and nothing put away. A project whose every trak is archived is not
  // this page: it draws the archived header, with `NothingOpen` where the rows would be.
  if (list.traks.length === 0 && list.archived === 0) return <NoTraks off={off.trak} />

  return (
    <>
      {/* Stale data stays on screen; the failure is a strip beside it, never the shell
          above — the rows are still true, so nothing may cover them or push them down.
          `role="status"` and not `alert`, because nothing is broken for the reader and
          the next poll may well fix it. */}
      {error !== null && (
        <div
          role="status"
          className="flex items-center gap-3 border-b border-border px-gutter py-2"
        >
          <Unplug size={12} aria-hidden className="shrink-0 text-tone-waiting" />
          <span className="text-sm text-fg-muted">
            Last refresh failed — showing what was here.
          </span>
          <span className="ml-auto">
            <Button variant="ghost" size="sm" onClick={() => onRetry()}>
              Retry
            </Button>
          </span>
        </div>
      )}
      <TrakSections
        traks={list.traks}
        archived={list.archived}
        rungs={rungs}
        agents={agents}
        phone={phone}
        stacked={stacked}
        rail={rail}
        trakOff={off.trak}
        early={early?.list}
        people={list.people}
        files={files}
        open={openTrak}
      />
    </>
  )
}

/** Say how far down the page `main` starts, so that it can fill the window under the bar. */
const reachFoot = (main: HTMLElement | null): void => {
  main?.style.setProperty("--above", `${String(main.offsetTop)}px`)
}

/**
 * The list, and whatever is open over it.
 *
 * The `drawer` is the router's `<Outlet />`, the trak drawer's mount point — `routes.ts`
 * makes the trak route a child of `TraksListPage`'s, so the list stays rendered and clickable beside the drawer rather
 * than being replaced by it. There is no scrim: triaging one trak against the next
 * should not cost a close.
 *
 * **Below the breakpoint the dock is the list's other piece of chrome**, in every state
 * of the page — starting a trak is the act that fixes an empty list, so the door may
 * not vanish with the rows. The `pb` is the scroller paying the dock back — the band,
 * the door raised 16px above it, and clearance, or the last row sits under both —
 * plus `safe-b`, because the dock itself rides the home-indicator inset higher
 * (`pb-safe-b` on `Dock`) and the reservation must move with it. On desktop the inset
 * is 0 and the whole class is inert above the breakpoint anyway. The drawer's `z-30`
 * covers the dock's `z-20`, so a trak opened over the list takes the whole screen.
 *
 * **The git bar is drawn here, in every state of the page, because every screen is.** The
 * shell route is this page, so the list and every drawer over it are under this tree; the
 * chrome above it may hold no data hook. On a desktop it is the strip along the foot, after
 * the outlet so its card opens over a drawer, and the list pays its 32px back with `pb-8`.
 * On a phone it is the dock's tabs, two either side of the door. The project checkout's
 * processes and the door to its files ride on it, at the strip's left edge and in the
 * dock's two left tabs.
 *
 * **The file browser and the ⌘K palette are drawn here for the same reason** — `tools`,
 * after the strip so the palette draws over everything.
 *
 * **A failed start is a panel stuck to the foot of the list**, above the strip or the dock:
 * `sticky` as the last thing in the flow, so the scroller gains exactly the panel's height at
 * its end, its open output included, and no row moves. A short list fills the window while it
 * is up, or the panel would stick to the last row instead. The Files panel never shares the
 * screen with a drawer from the outlet: `useProjectTools` keeps one of the two.
 */
const TraksListView = (props: TraksListViewProps): ReactNode => {
  const { phone, goals, dismissal, openGoal, git, processes, usage, browser, off, early, failed } =
    props
  return (
    <>
      <main
        ref={failed === undefined ? undefined : reachFoot}
        className={`flex flex-col pb-8 max-sm:pb-[calc(--spacing(24)+var(--spacing-safe-b))] ${failed === undefined ? "" : "min-h-[calc(100dvh-var(--above,0px))]"}`}
      >
        {props.offer}
        {/* In every state too: a goal at its plan gate has opened nothing, so the list it
            sits over may well be empty. */}
        {goals !== undefined && (
          <GoalStack
            goals={goals.goals.filter((g) => !g.dismissed)}
            open={openGoal}
            phone={phone}
            people={goals.people}
            onDismiss={dismissal.dismiss}
            dismissing={dismissal.dismissing}
            early={early}
          />
        )}
        <Rows {...props} />
        {failed !== undefined && (
          <div className="sticky bottom-8 z-20 mt-auto px-gutter sm:pb-2 max-sm:bottom-[calc(--spacing(24)+var(--spacing-safe-b))]">
            <StartFailedPanel {...failed} />
          </div>
        )}
      </main>
      {phone && (
        <GitDock
          bar={git}
          processes={processes}
          usage={usage}
          onFiles={browser.toggle}
          off={off}
          early={early}
        />
      )}
      {props.drawer}
      {!phone && (
        <GitStrip
          bar={git}
          processes={processes}
          usage={usage}
          files={browser}
          trakOff={off.trak}
          early={early}
        />
      )}
      {props.tools}
    </>
  )
}

export default TraksListView
