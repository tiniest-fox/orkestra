/**
 * Which projects on a host's page are covered by the waiting screen (`WaitingScreen`), and
 * whether it is on its way out.
 *
 * **A wait begins where a shown project's engine is starting or asleep, and ends when its
 * frame has drawn.** So the cover stays through the engine answering and the client loading.
 * A project already started when it is first shown gets none: nothing of it is starting, and
 * its frame draws its own loading as it always has. A project switched away from keeps its
 * wait only while its frame is mounted. A failure, a clone or a missing `.orkestra/` ends it.
 *
 * **A selected project whose own page can be drawn early (`startsEarly`) waits for nothing**:
 * its frame is mounted already and says itself that the project is starting. Shown in the
 * drawer's box it waits like any other, over that frame where one is mounted.
 *
 * **A frame that cannot say it has drawn never holds the cover.** A client from before it
 * could is read as drawn on its first report (`api/frame.ts`), and one that has reported
 * nothing at all `SILENT_MS` after its document loaded is uncovered as it is.
 *
 * Changed during render rather than in an effect, for `useVisited`'s reason: the pane would
 * paint uncovered for a frame.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import type { FrameScreen } from "../../api/frame"
import type { RailProjectDto } from "../../api/types"
import { startsEarly } from "./tile"
import type { Mounted } from "./useFrameScreen"

/** `--animate-leave`'s duration in `styles.css`. */
const FADE_MS = 200

/** Long enough for a loaded client to run and report, which takes it milliseconds. */
const SILENT_MS = 3000

export type Wait = "waiting" | "leaving"

const waitOf = (
  project: RailProjectDto,
  held: Wait | undefined,
  {
    selected,
    shown,
    mounted,
    drawn,
  }: Readonly<Record<"selected" | "shown" | "mounted" | "drawn", boolean>>,
): Wait | undefined => {
  if (project.progress !== undefined || project.noOrkestra !== undefined) return undefined
  if (selected && startsEarly(project)) return undefined
  if (project.engine === "starting" || project.engine === "asleep")
    return shown ? "waiting" : undefined
  if (held === undefined || project.engine !== "started" || !(shown || mounted)) return undefined
  return drawn ? "leaving" : held
}

const same = (a: ReadonlyMap<string, Wait>, b: ReadonlyMap<string, Wait>): boolean =>
  a.size === b.size && [...a].every(([path, wait]) => b.get(path) === wait)

export const useWaits = ({
  host,
  projects,
  selected,
  shown,
  mounted,
  reportOf,
}: {
  /** The shell's window keeps its own panes, so nothing waits there. */
  readonly host: boolean
  readonly projects: readonly RailProjectDto[]
  /** The project selected, none while the drawer's box has one. */
  readonly selected: string | undefined
  /** The project selected or in the drawer's box. */
  readonly shown: string | undefined
  /** Every frame mounted now. */
  readonly mounted: readonly Mounted[]
  /** A frame's last report, `undefined` before its first. */
  readonly reportOf: (project: RailProjectDto) => FrameScreen | undefined
}): {
  readonly waits: ReadonlyMap<string, Wait>
  /** A frame has loaded its document, by its `visitId`. */
  readonly onLoad: (id: string) => void
} => {
  const [held, setHeld] = useState<ReadonlyMap<string, Wait>>(new Map())
  const [silent, setSilent] = useState<ReadonlySet<string>>(new Set())
  const isMounted = (id: string): boolean => mounted.some((frame) => frame.id === id)

  const next = new Map<string, Wait>()
  if (host)
    for (const project of projects) {
      const { path } = project
      const report = reportOf(project)
      const frame = mounted.find((one) => one.project.path === path)
      const wait = waitOf(project, held.get(path), {
        selected: path === selected,
        shown: path === shown,
        mounted: frame !== undefined,
        drawn: report === undefined ? frame !== undefined && silent.has(frame.id) : report.drawn,
      })
      if (wait !== undefined) next.set(path, wait)
    }
  const waits = same(held, next) ? held : next
  if (waits !== held) setHeld(waits)
  // A frame that mounts again loads again, and has its own time to speak.
  if ([...silent].some((id) => !isMounted(id))) setSilent(new Set([...silent].filter(isMounted)))

  useEffect(() => {
    if (![...waits.values()].includes("leaving")) return undefined
    const faded = window.setTimeout(() => {
      setHeld((now) => new Map([...now].filter(([, wait]) => wait !== "leaving")))
    }, FADE_MS)
    return () => window.clearTimeout(faded)
  }, [waits])

  const timers = useRef(new Map<string, number>())
  useEffect(() => {
    const running = timers.current
    return () => {
      for (const timer of running.values()) window.clearTimeout(timer)
    }
  }, [])
  const onLoad = useCallback((id: string) => {
    window.clearTimeout(timers.current.get(id))
    timers.current.set(
      id,
      window.setTimeout(() => setSilent((now) => new Set(now).add(id)), SILENT_MS),
    )
  }, [])
  return { waits, onLoad }
}
