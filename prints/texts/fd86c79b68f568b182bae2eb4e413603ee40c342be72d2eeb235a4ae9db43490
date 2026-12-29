/**
 * Every project whose frame a host's page keeps mounted, in the order each was mounted, so
 * that switching back finds a project where it was left.
 *
 * **A frame mounts only as its project is shown, and is dropped once its engine leaves
 * `started` or the project leaves the rail.** Kept past that, it would mount again by itself
 * when the engine next started, and load a whole client from it for a project nobody is
 * looking at — which a host counts as use.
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
import { frameHref } from "./tile"

export interface Visit {
  readonly path: string
  /** The trak the frame mounted at; absent, as `goal` is, for its list. */
  readonly trak: string | undefined
  /** The goal the frame mounted at, where it mounted at no trak. */
  readonly goal: string | undefined
}

export const useVisited = (
  projects: readonly RailProjectDto[],
  shown: string | undefined,
  /** The trak a project whose frame mounts now mounts at. */
  trak: string | undefined,
  /** The goal it mounts at, where no trak is named. */
  goal: string | undefined,
): readonly Visit[] => {
  const [visited, setVisited] = useState<readonly Visit[]>([])
  const drawable = (path: string): boolean =>
    frameHref(projects.find((project) => project.path === path)) !== undefined
  const kept = visited.filter((visit) => drawable(visit.path))
  const mounts =
    shown !== undefined && drawable(shown) && !kept.some((visit) => visit.path === shown)
  if (!mounts && kept.length === visited.length) return visited
  const next = mounts ? [...kept, { path: shown, trak, goal }] : kept
  setVisited(next)
  return next
}
