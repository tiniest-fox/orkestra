/**
 * Everything a host's page keeps about the project frames it draws: which are mounted
 * (`useVisited`), what each has said (`useFrameScreen`), and which are still covered by the
 * waiting screen (`useWaits`). One hook, because each reads the one before it.
 */

import type { RailProjectDto } from "../../api/types"
import { useFrameScreen } from "./useFrameScreen"
import type { Placed } from "./useFrameScreen"
import { useVisited, visitId } from "./useVisited"
import type { Visit } from "./useVisited"
import { useWaits } from "./useWaits"
import type { Wait } from "./useWaits"

export interface ProjectFramesState {
  readonly visited: readonly Visit[]
  readonly waits: ReadonlyMap<string, Wait>
  /** A frame has loaded its document, by its `visitId`. */
  readonly onLoad: (id: string) => void
  /** Ask the selected project's frame to open search; absent where it cannot, or is covered. */
  readonly search: (() => void) | undefined
  /** The placed frame's drawer is wide. */
  readonly wide: boolean
  /** The selected project's frame or waiting screen is drawn over the pane. */
  readonly covered: boolean
}

export const useProjectFrames = ({
  host,
  projects,
  selected,
  placed,
  header,
}: {
  readonly host: boolean
  readonly projects: readonly RailProjectDto[]
  readonly selected: RailProjectDto | undefined
  readonly placed: Placed | undefined
  /** The page draws its phone header over every frame. */
  readonly header: boolean
}): ProjectFramesState => {
  const shown = selected?.path ?? placed?.project.path
  const visited = useVisited(
    projects,
    shown,
    selected === undefined ? placed?.drawer.trak : undefined,
    selected === undefined ? placed?.drawer.goal : undefined,
    selected === undefined,
  )
  const mounted = projects.flatMap((project) =>
    visited
      .filter((visit) => visit.path === project.path)
      .map((visit) => ({ project, id: visitId(visit) })),
  )
  const { search, wide, reportOf } = useFrameScreen(mounted, selected, header, placed)
  const { waits, onLoad } = useWaits({
    host,
    projects,
    selected: selected?.path,
    shown,
    mounted,
    reportOf,
  })
  const wait = selected === undefined ? undefined : waits.get(selected.path)
  return {
    visited,
    waits,
    onLoad,
    search: wait === "waiting" ? undefined : search,
    wide,
    covered: wait !== undefined || mounted.some(({ project }) => project === selected),
  }
}
