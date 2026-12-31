/**
 * Every project whose frame a host's page keeps mounted, in the order each was mounted, so
 * that switching back finds a project where it was left.
 *
 * **A frame mounts only as its project is shown, and is dropped once its engine leaves
 * `started` or the project leaves the rail.** Kept past that, it would mount again by itself
 * when the engine next started, and load a whole client from it for a project nobody is
 * looking at — which a host counts as use.
 *
 * **A project whose page can be drawn early (`startsEarly`) mounts as it is selected, before
 * its engine is started**, and keeps that frame through every state up to `started` and into
 * it, selected or not. From then on it is a live frame like any other: when its engine stops
 * the frame is dropped, since a page that has been live never draws the host's lists again.
 * Where the project is still selected a new early frame takes its place in the same render.
 * The drawer's box mounts no early frame.
 *
 * Changed during render rather than in an effect: a frame added one commit late would mount
 * a paint after the switch that asked for it, and the pane under it would flash between.
 *
 * **A project shown in the drawer's box remembers the trak or goal it opened at**, and its
 * frame mounts there rather than at its list. Kept with the visit rather than read each
 * render, because a frame whose address changed after it mounted would load again.
 */

import { useState } from "react"
import type { RailProjectDto } from "../../api/types"
import { startsEarly } from "./tile"

export interface Visit {
  readonly path: string
  /** The trak the frame mounted at; absent, as `goal` is, for its list. */
  readonly trak: string | undefined
  /** The goal the frame mounted at, where it mounted at no trak. */
  readonly goal: string | undefined
  /** Mounted before the engine started, and it has not started since. */
  readonly early?: true
  /**
   * How many frames of this project this one follows with no gap between; absent for none.
   * With `path` it names one frame, which is what tells a new one from the one it replaced.
   */
  readonly nth?: number
}

/** One mounted frame's name, which no frame before it in the same box had. */
export const visitId = ({ path, nth }: Visit): string => `${String(nth ?? 0)} ${path}`

/** The visit as the project stands now, or `undefined` once its frame is to go. */
const keptAs = (visit: Visit, project: RailProjectDto | undefined): Visit | undefined => {
  if (project?.href === undefined) return undefined
  if (project.engine === "started") {
    if (visit.early === undefined) return visit
    const { early: _, ...live } = visit
    return live
  }
  return visit.early === true && startsEarly(project) ? visit : undefined
}

export const useVisited = (
  projects: readonly RailProjectDto[],
  shown: string | undefined,
  /** The trak a project whose frame mounts now mounts at. */
  trak: string | undefined,
  /** The goal it mounts at, where no trak is named. */
  goal: string | undefined,
  /** `shown` is in the drawer's box rather than selected. */
  placed = false,
): readonly Visit[] => {
  const [visited, setVisited] = useState<readonly Visit[]>([])
  const find = (path: string | undefined): RailProjectDto | undefined =>
    projects.find((project) => project.path === path)
  const kept = visited.flatMap((visit) => keptAs(visit, find(visit.path)) ?? [])
  const project = find(shown)
  const early = project !== undefined && !placed && startsEarly(project)
  const mounts =
    project?.href !== undefined &&
    (project.engine === "started" || early) &&
    !kept.some((visit) => visit.path === shown)
  const same = kept.length === visited.length && kept.every((visit, at) => visit === visited[at])
  if (!mounts && same) return visited
  const before = visited.find((visit) => visit.path === shown)
  const next = mounts
    ? [
        ...kept,
        {
          path: project.path,
          trak,
          goal,
          ...(early ? { early } : {}),
          ...(before === undefined ? {} : { nth: (before.nth ?? 0) + 1 }),
        },
      ]
    : kept
  setVisited(next)
  return next
}
