import type { ReactNode } from "react"
import { UNDER_HEADER } from "../../api/frame"
import type { RailProjectDto } from "../../api/types"
import { visitId } from "./useVisited"
import type { Visit } from "./useVisited"
import type { Wait } from "./useWaits"
import WaitingScreen from "./WaitingScreen"

/** Where one frame's box is: hidden, over the whole pane, or in the drawer's box. */
const boxClass = (placed: { readonly wide: boolean; readonly phone: boolean } | undefined) => {
  if (placed === undefined) return "absolute inset-x-0 top-0 bottom-safe-b flex flex-col"
  if (placed.phone) return "fixed inset-0 z-30 flex flex-col bg-canvas pt-safe-t pb-safe-b"
  return `absolute inset-y-0 right-0 z-30 flex max-w-full flex-col border-l border-border bg-canvas shadow-modal ${placed.wide ? "w-drawer-wide" : "w-drawer"}`
}

/** A frame first shown in the drawer's box mounts at its trak or goal, under its project's `href`. */
const source = (href: string, { trak, goal }: Visit): string => {
  const id = trak ?? goal
  if (id === undefined) return href
  const screen = trak === undefined ? "goals" : "traks"
  return `${href.replace(/\/?$/, "/")}${screen}/${encodeURIComponent(id)}`
}

/**
 * The client of every project in `visited`, one frame each, over the pane.
 *
 * **A frame is hidden, never unmounted, when another project is selected.** Each project
 * is its own document under its own engine, so one unmounted is a reload and loses its
 * place — the shell keeps its native views alive off screen for the same reason. `hidden`
 * takes it off screen and `inert` out of the focus order and the accessibility tree. A
 * hidden frame closes its stream and sends its engine nothing until it is shown again —
 * `api/seen.ts` — so keeping its place costs the page's memory and no request.
 *
 * **A project has a frame once its engine is started, or as soon as it is selected where the
 * host marks it `remembered`.** The host answers any other project it cannot forward to with
 * a JSON body, and a frame would show it as text; the pane draws the failure or the box draws
 * the waiting screen instead, and the frame mounts once the engine answers. A remembered
 * project's page is the host's to serve: it draws the host's lists and says itself that the
 * project is starting or did not start, and becomes the live page in the same frame.
 * A live frame whose engine stops is dropped, and mounts again only when it is next shown —
 * `useVisited`, which says what takes its place on a remembered project still selected. The
 * frame is keyed by its visit, so that one is a new element and not the dead page.
 *
 * **The waiting screen is drawn in the box its project's frame will have**, which exists
 * before the frame does, and over the frame until that has drawn — `useWaits`. The covered
 * frame is `inert`, since nobody can see what a press or a focus would reach. Only a frame
 * that opens at its list may be stood in for by the greyed one. The failure in the drawer's box
 * hides a frame mounted early under it, which keeps its place.
 *
 * **A frame placed in the drawer's box keeps its element**, and only its box's classes
 * move: on a desk to the right edge at the drawer's width, the pane pressable beside it
 * with no scrim; on a phone over the whole screen. The host's strip is the box's first
 * child, so the frame sits below it by whatever height the strip draws. The strip's slot
 * is before the frame in every box, so drawing it never moves the frame, which would load
 * it again.
 */
const ProjectFrames = ({
  projects,
  visited,
  selected,
  placed,
  waits,
  header,
  onLoad,
}: {
  readonly projects: readonly RailProjectDto[]
  readonly visited: readonly Visit[]
  readonly selected: string | undefined
  /** The project whose frame is in the drawer's box, and how the box is drawn. */
  readonly placed:
    | {
        readonly path: string
        readonly wide: boolean
        readonly phone: boolean
        readonly strip: ReactNode
        /** What the box holds in the frame's place, where the project's start failed. */
        readonly failed: ReactNode
      }
    | undefined
  readonly waits: ReadonlyMap<string, Wait>
  /** The page draws its phone header over every frame. */
  readonly header: boolean
  /** A frame has loaded its document, by its `visitId`. */
  readonly onLoad: (id: string) => void
}): ReactNode => {
  const visitOf = (path: string): Visit | undefined => visited.find((visit) => visit.path === path)
  // A box with no frame yet comes last, where its frame is mounted: a box that moved among
  // the others would load its frame again.
  const paths = new Set([
    ...visited.map((visit) => visit.path),
    ...waits.keys(),
    ...(placed === undefined ? [] : [placed.path]),
  ])
  return [...paths].map((path) => {
    const visit = visitOf(path)
    const project = projects.find((p) => p.path === path)
    if (project === undefined) return null
    const href = visit === undefined ? undefined : project.href
    const wait = waits.get(path)
    const here = placed?.path === path ? placed : undefined
    const shown = path === selected || here !== undefined
    return (
      // The box is what is positioned, because a frame is a replaced element: placed by its
      // four edges alone it keeps its intrinsic 300×150. It stops short of the home
      // indicator, which a document inside a frame cannot see to pay for itself, and which
      // the greyed list inside it must therefore not pay for a second time.
      <div key={path} hidden={!shown} inert={!shown} className={boxClass(here)}>
        {here === undefined ? null : <div className="shrink-0">{here.strip}</div>}
        <div className="relative flex min-h-0 flex-1 flex-col [--spacing-safe-b:0px]">
          {href !== undefined && visit !== undefined && (
            // No sandbox, unlike a view's frame: this is the app itself, on this origin, and it
            // needs its scripts and its origin both — a sandbox granting the two is none.
            // oxlint-disable-next-line react/iframe-missing-sandbox -- the frame is this origin's own app
            <iframe
              key={visitId(visit)}
              hidden={here !== undefined && here.failed !== undefined}
              src={source(href, visit)}
              title={project.name}
              name={header && visit.early === true ? UNDER_HEADER : undefined}
              inert={wait === "waiting"}
              onLoad={() => onLoad(visitId(visit))}
              className="min-h-0 w-full flex-1 border-0 bg-canvas"
            />
          )}
          {wait !== undefined && (
            <WaitingScreen
              name={project.name}
              href={project.href}
              list={here === undefined && visit?.trak === undefined && visit?.goal === undefined}
              leaving={wait === "leaving"}
            />
          )}
          {here?.failed}
        </div>
      </div>
    )
  })
}

export default ProjectFrames
