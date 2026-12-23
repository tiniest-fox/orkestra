/**
 * Every project the page has shown, in the order it first showed each — the frames a
 * host's page keeps mounted, so that switching back finds a project where it was left.
 *
 * Grown during render rather than in an effect: a frame added one commit late would mount
 * a paint after the switch that asked for it, and the pane under it would flash between.
 * Never shrinks — a frame that left the list would lose its place, which is what keeping
 * it is for.
 *
 * **A project first shown in the drawer's box remembers the trak or goal it opened at**, and its
 * frame mounts there rather than at its list. Kept with the visit rather than read each
 * render, because a frame whose address changed after it mounted would load again.
 */

import { useState } from "react"

export interface Visit {
  readonly path: string
  /** The trak the frame mounted at; absent, as `goal` is, for its list. */
  readonly trak: string | undefined
  /** The goal the frame mounted at, where it mounted at no trak. */
  readonly goal: string | undefined
}

export const useVisited = (
  shown: string | undefined,
  /** The trak a project first shown now mounts at. */
  trak: string | undefined,
  /** The goal it mounts at, where no trak is named. */
  goal: string | undefined,
): readonly Visit[] => {
  const [visited, setVisited] = useState<readonly Visit[]>([])
  if (shown === undefined || visited.some((visit) => visit.path === shown)) return visited
  const next = [...visited, { path: shown, trak, goal }]
  setVisited(next)
  return next
}
