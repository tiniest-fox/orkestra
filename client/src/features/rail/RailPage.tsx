import type { ReactNode } from "react"
import { useState } from "react"
import { Unplug } from "lucide-react"
import EmptyState from "../../components/EmptyState"
import type { RailProjectDto } from "../../api/types"
import { usePhone } from "../../hooks/usePhone"
import { useHostRail } from "../../slots"
import type { HostRail } from "../../slots"
import { useOpenProject } from "../launcher/useOpenProject"
import type { OpenProject } from "../launcher/useOpenProject"
import ClonePane from "./ClonePane"
import EmptyWindow from "./EmptyWindow"
import FailedPane from "./FailedPane"
import OrkestraPane from "./OrkestraPane"
import ProjectFrames from "./ProjectFrames"
import ProjectHeader from "./ProjectHeader"
import ProjectRail from "./ProjectRail"
import ProjectSheet from "./ProjectSheet"
import type { Placed } from "./useFrameScreen"
import { usePane } from "./usePane"
import { useProjectFrames } from "./useProjectFrames"
import { useRail } from "./useRail"
import { useRailPresses } from "./useRailPresses"
import type { RailPresses } from "./useRail"
import { useSweepTrakLists } from "./useSweepTrakLists"

/** The engine did not start, or the shell will not start one. */
const failed = ({ engine }: RailProjectDto): boolean => engine === "failed" || engine === "refused"

/**
 * What the pane draws for the project the rail has selected.
 *
 * **In the shell a started project draws the same frame as one that is starting**, and that
 * is the point: the frame
 * is the trak list's own first load, the shell lays the project's client over it the
 * moment its engine answers, and the client's first paint is this frame again — so the
 * app arrives in place. The shell never says an engine is starting, which was accepted. A
 * clone does say so, since nothing of the project exists yet for the frame to stand for.
 * **On a host's page a project starting or asleep draws nothing here**: `ProjectFrames`
 * draws its waiting screen over the pane, and its frame there after. Nor does one whose own
 * page is framed already, which says for itself that the start failed.
 *
 * On a host's page the start page's button opens the repo search, a failed project's
 * remove asks first, and a project with no `.orkestra/` asks whether to start it.
 */
const Pane = ({
  project,
  presses,
  open,
  cloud,
  covered,
}: {
  readonly project: RailProjectDto | undefined
  readonly presses: RailPresses
  readonly open: OpenProject
  /** The host's parts: its presses, absent in the shell, its words, and who may do what. */
  readonly cloud: HostRail
  /** The page draws the project's frame or its waiting screen over this box. */
  readonly covered: boolean
}): ReactNode => {
  const host = cloud.presses
  const onAsk = host?.ask
  // A member adds, starts and removes nothing.
  const admin = cloud.adminFor(project?.path)
  if (project === undefined)
    return (
      <EmptyWindow
        press={open}
        host={host !== undefined}
        onSearch={cloud.add ? host?.search : undefined}
        empty={cloud.empty}
      />
    )
  if (project.progress !== undefined)
    return <ClonePane name={project.name} progress={project.progress} />
  if (project.noOrkestra !== undefined && host !== undefined)
    return (
      <OrkestraPane
        project={project}
        busy={host.answering === project.path}
        said={host.answerSaid?.path === project.path ? host.answerSaid.said : undefined}
        onStart={host.start}
        onCancel={host.cancel}
        onRemove={host.ask}
        admin={admin}
      />
    )
  if (covered) return null
  if (failed(project))
    return (
      <FailedPane
        project={project}
        onRetry={onAsk === undefined ? presses.retry : undefined}
        onRemove={host === undefined ? presses.remove : admin ? onAsk : undefined}
        removeLabel={onAsk === undefined ? "Remove from window" : "Remove project…"}
      />
    )
  return <EmptyState loading />
}

/**
 * The host's drawer, placed only while no project is selected, over a project with something
 * to draw in its box: a frame, the waiting screen before it, or why the start failed. A
 * project still being cloned, one with no `.orkestra/` and one nobody has started have none.
 */
const placedOf = (
  drawer: HostRail["drawer"],
  selected: RailProjectDto | undefined,
  projects: readonly RailProjectDto[],
): Placed | undefined => {
  if (drawer === undefined || selected !== undefined) return undefined
  const project = projects.find((p) => p.path === drawer.path)
  if (project === undefined || project.href === undefined || project.engine === "off")
    return undefined
  if (project.progress !== undefined || project.noOrkestra !== undefined) return undefined
  return { project, drawer }
}

/** The pane before the rail's first read: loading, or why it could not be read. */
const Unread = ({ error }: { readonly error: Error | null }): ReactNode =>
  error === null ? (
    <EmptyState loading />
  ) : (
    <EmptyState tone="bad" icon={Unplug} title="Could not read this window’s projects">
      {error.message}
    </EmptyState>
  )

/**
 * A window of Orkestra.app, or a host's page: the project rail down its left edge, and
 * the pane.
 *
 * **In the shell, most of the time the pane is not this page's.** Each started project is
 * the engine's own client in a native view the shell lays over the pane, and the view of a
 * project that is not selected stays alive off screen — which is what lets a switch keep
 * each project's place. So this page draws the rail always, and the pane only for a
 * project with no client: starting, failed, refused, or none at all. `usePane` tells the
 * shell where that box is.
 *
 * **On a host's page the page is the shell.** A started project carries an `href`, and
 * `ProjectFrames` keeps a frame per project shown over the pane, hidden rather than
 * unmounted when another is picked, until its engine stops. While a project starts, its
 * waiting screen covers the pane until the frame has drawn (`WaitingScreen`), with the rail
 * and the phone's header live and its search off. A project the host marks `remembered` is
 * framed at once instead: its own page draws the host's lists, the phone's header says the
 * project is starting or did not start, and search works. Its list is `host`: the add tile opens a search of
 * the person's GitHub repos, the tile's menu and the remove it confirms are the page's own
 * (the host's presses and overlays), and the rail ends in a gear that opens the host's settings
 * in the pane. **Every part only a host draws is the host's to provide**, reached through one slot,
 * `useHostRail` in `slots.tsx`, whose public answer draws nothing. **While a pane of the host's own is open,
 * its settings or another, no project is selected**, so every frame is hidden and none covers it;
 * a press on a tile closes it. A project's own settings open in the
 * same pane, from its tile's menu.
 *
 * **A host's member is offered only what a member may do** — the slot's role: no Add, no
 * Remove, no Start and no Project settings, and in Settings only their own credential
 * and devices.
 *
 * **On a host with two or more teams the rail and the sheet group projects by team**
 * (the slot's `tiles` and `sections`), each team's header the way into its menu: Expand or Collapse, and for an
 * admin of the team, Add to it and its settings, which open in the pane in Settings'
 * place. A team's admin removes and starts its projects and opens their Project
 * settings as a host admin does. Which groups are folded is this device's own.
 *
 * The host's overlays draw after the phone's sheet, so a tile's menu opened from it draws over it.
 *
 * **The phone layout is a host's alone.** On a phone the rail becomes a strip across the
 * top that opens a sheet — but the shell's window can be narrowed past the breakpoint
 * too, and there the sheet would draw under the native view laid over the pane. So the
 * strip is drawn only for a list the page frames itself, and while the first read is
 * still out, since a phone that waited on it would draw a desk's rail first.
 *
 * **A host may show one project's drawer alone, holding a trak or a goal, over the pane** —
 * the slot's `drawer`, while no project is selected. That project's frame is placed in the drawer's
 * box with the host's strip above it, counts as shown on the back stack, and draws only its
 * drawer; the pane stays drawn beside it on a desk.
 *
 * **The strip is the whole header** — `ProjectHeader`, which adds the other projects
 * waiting and the frame's search, while the frame draws no bar of its own. It is the same
 * header over every screen of the frame and over every pane without one, a host's
 * own among them, which it draws by the slot's `title` and `icon`.
 */
const RailPage = (): ReactNode => {
  const { state, presses } = useRail()
  const folder = useOpenProject()
  const pane = usePane()
  const phone = usePhone()
  const [sheet, setSheet] = useState(false)
  const rail = state.data
  useSweepTrakLists(rail)
  const host = rail?.host === true
  const compact = phone && (rail === undefined || host)
  const projects = rail?.projects ?? []
  const cloud = useHostRail({
    host,
    rail,
    phone: compact,
    onChosen: () => setSheet(false),
  })
  const hostOpen = cloud.open
  const edits = cloud.presses
  const { select, onMenu } = useRailPresses(edits, presses)
  const open = hostOpen ? undefined : rail?.selected
  const selected = projects.find((project) => project.path === open)
  const placed = placedOf(cloud.drawer, selected, projects)
  const frames = useProjectFrames({ host, projects, selected, placed, header: compact })
  const paneOf = (project: RailProjectDto | undefined, covered: boolean): ReactNode => (
    <Pane project={project} presses={presses} open={folder} cloud={cloud} covered={covered} />
  )
  return (
    <div className={`flex h-full bg-canvas text-fg ${compact ? "flex-col" : ""}`}>
      {compact ? (
        <ProjectHeader
          project={selected}
          title={cloud.title}
          icon={cloud.icon}
          projects={projects}
          search={frames.search}
          onOpen={() => setSheet(true)}
        />
      ) : (
        <ProjectRail
          projects={projects}
          selected={open}
          adding={folder.disabled}
          onSelect={select}
          onMenu={onMenu}
          onAdd={host ? (cloud.add ? edits?.search : undefined) : folder.pick}
          addLabel={host ? "Add a project from GitHub…" : "Open another folder…"}
          settings={cloud.gear}
          grouped={cloud.tiles}
        />
      )}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col pb-safe-b">
        <main ref={pane} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {hostOpen ? (
            cloud.pane
          ) : rail !== undefined ? (
            paneOf(selected, frames.covered)
          ) : (
            <Unread error={state.error} />
          )}
        </main>
        <ProjectFrames
          projects={projects}
          visited={frames.visited}
          selected={selected?.path}
          placed={
            placed === undefined
              ? undefined
              : {
                  path: placed.project.path,
                  wide: frames.wide,
                  phone: compact,
                  strip: placed.drawer.strip,
                  failed: failed(placed.project) ? paneOf(placed.project, false) : undefined,
                }
          }
          waits={frames.waits}
          header={compact}
          onLoad={frames.onLoad}
        />
      </div>
      {compact && sheet && (
        <ProjectSheet
          projects={projects}
          selected={open}
          onSelect={select}
          onMenu={host ? onMenu : undefined}
          onAdd={cloud.add ? edits?.search : undefined}
          settings={cloud.gear?.onOpen}
          grouped={cloud.sections}
          onClose={() => setSheet(false)}
        />
      )}
      {cloud.overlays}
    </div>
  )
}

export default RailPage
