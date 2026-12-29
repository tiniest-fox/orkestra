import type { ReactNode } from "react"
import type { RailProjectDto } from "../../api/types"
import { frameHref } from "./tile"
import type { Visit } from "./useVisited"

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
 * **Only a project whose engine is started has a frame.** The host answers a project it
 * cannot forward to with a JSON body, and a frame would show it as text; the pane draws
 * the loading frame or the failure instead, and the frame mounts once the engine answers.
 * One whose engine stops is dropped, and mounts again only when it is next shown —
 * `useVisited`.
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
      }
    | undefined
}): ReactNode =>
  visited.map((visit) => {
    const { path } = visit
    const project = projects.find((p) => p.path === path)
    const href = frameHref(project)
    if (project === undefined || href === undefined) return null
    const here = placed?.path === path ? placed : undefined
    const shown = path === selected || here !== undefined
    return (
      // The box is what is positioned, because a frame is a replaced element: placed by its
      // four edges alone it keeps its intrinsic 300×150. It stops short of the home
      // indicator, which a document inside a frame cannot see to pay for itself.
      <div key={path} hidden={!shown} inert={!shown} className={boxClass(here)}>
        {here === undefined ? null : <div className="shrink-0">{here.strip}</div>}
        {/* No sandbox, unlike a view's frame: this is the app itself, on this origin, and it
            needs its scripts and its origin both — a sandbox granting the two is none. */}
        {/* oxlint-disable-next-line react/iframe-missing-sandbox -- the frame is this origin's own app */}
        <iframe
          src={source(href, visit)}
          title={project.name}
          className="min-h-0 w-full flex-1 border-0 bg-canvas"
        />
      </div>
    )
  })

export default ProjectFrames
