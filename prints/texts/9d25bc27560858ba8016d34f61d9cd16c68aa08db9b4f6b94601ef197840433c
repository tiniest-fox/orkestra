/**
 * The press that asks the open project's frame to open search — `api/frame.ts` says why
 * the page listens.
 *
 * Each frame is told whether this page draws its phone header over it, which is what the
 * frame's bar stands down on. Every frame's report is held, keyed by its prefix. A frame
 * that has said nothing has no search to ask for: one still loading, or a client from
 * before the frame spoke. Nor does a pane with no frame at all.
 *
 * **Each frame is also told whether it is shown**, so the frames together hold at most one
 * entry over home on the back stack they share with this page — `api/frame.ts` says how.
 * The shown frame is told only once no other frame holds an entry, and a frame giving its
 * entry up says so in its next report, which is what lets it be told. A frame placed in
 * the drawer's box (`placed`) counts as shown, so Back closes its drawer.
 *
 * **What a frame reported is forgotten when it unmounts.** It says nothing as it goes, so a
 * report of an entry it held would keep every later frame from being told it is shown, and
 * a frame that believes it is hidden sends its engine nothing (`api/seen.ts`).
 *
 * **The placed frame is told to draw its drawer alone and which trak or goal to open**, and every
 * frame told so before is told to stop once it is no longer placed. What the placed frame
 * reports — the trak or goal its drawer holds, whether it is wide, and a step — goes to the host.
 */

import { useEffect, useRef, useState } from "react"
import {
  askSearch,
  frameBase,
  tellDrawer,
  tellHeader,
  tellShown,
  watchScreens,
} from "../../api/frame"
import type { FrameScreen } from "../../api/frame"
import type { RailProjectDto } from "../../api/types"
import type { HostDrawer } from "../../slots"
import { frameHref } from "./tile"

/** A project's frame placed in the drawer's box, and what the host asked of it. */
export interface Placed {
  readonly project: RailProjectDto
  readonly drawer: HostDrawer
}

export interface FrameScreens {
  /** Ask the selected project's frame to open search; absent where it cannot. */
  readonly search: (() => void) | undefined
  /** The placed frame's drawer is wide. */
  readonly wide: boolean
  /** What a project's mounted frame last reported; `undefined` before it has spoken. */
  readonly reportOf: (project: RailProjectDto) => FrameScreen | undefined
}

const baseOf = (project: RailProjectDto | undefined): string | undefined => {
  const href = frameHref(project)
  return href === undefined ? undefined : frameBase(href)
}

/** The same map, or one without the frames that are gone. */
const only = <A>(
  held: ReadonlyMap<string, A>,
  bases: ReadonlySet<string | undefined>,
): ReadonlyMap<string, A> =>
  [...held.keys()].every((base) => bases.has(base))
    ? held
    : new Map([...held].filter(([base]) => bases.has(base)))

export const useFrameScreen = (
  /** Every project whose frame is mounted now. */
  mounted: readonly RailProjectDto[],
  selected: RailProjectDto | undefined,
  /** This page draws its phone header over every frame. */
  drawn: boolean,
  placed: Placed | undefined,
): FrameScreens => {
  const [reported, setScreens] = useState<ReadonlyMap<string, FrameScreen>>(new Map())
  const [widths, setWide] = useState<ReadonlyMap<string, boolean>>(new Map())
  // Dropped during render, so no effect below ever reads a frame that is gone.
  const bases = new Set(mounted.map(baseOf))
  const screens = only(reported, bases)
  const wide = only(widths, bases)
  if (screens !== reported) setScreens(screens)
  if (wide !== widths) setWide(wide)
  const drawerBase = baseOf(placed?.project)
  // The latest placement, read by the one subscription below rather than resubscribing.
  const latest = useRef({ base: drawerBase, placed })
  useEffect(() => {
    latest.current = { base: drawerBase, placed }
  }, [drawerBase, placed])
  useEffect(
    () =>
      watchScreens({
        onScreen: (screen) => {
          setScreens((held) => new Map(held).set(screen.base, screen))
        },
        onOpen: (open) => {
          setWide((held) =>
            held.get(open.base) === open.wide ? held : new Map(held).set(open.base, open.wide),
          )
          const now = latest.current
          if (now.placed !== undefined && open.base === now.base)
            now.placed.drawer.onDrawerOpen(now.placed.project.path, open.trak, open.wide, open.goal)
        },
        onStep: (base, step) => {
          const now = latest.current
          if (now.placed !== undefined && base === now.base)
            now.placed.drawer.onDrawerStep(now.placed.project.path, step)
        },
      }),
    [],
  )
  // Every frame that has spoken is told again whenever the page crosses its breakpoint,
  // and a frame is told on its first report — so none waits on a later change to learn it.
  useEffect(() => {
    for (const screen of screens.values()) tellHeader(screen.frame, drawn)
  }, [screens, drawn])
  const base = baseOf(selected) ?? drawerBase
  // Every report re-sends both answers; a frame acts only on a change.
  useEffect(() => {
    let held = false
    for (const screen of screens.values())
      if (screen.base !== base) {
        tellShown(screen.frame, false)
        held ||= screen.held
      }
    const open = base === undefined ? undefined : screens.get(base)
    if (open !== undefined && !held) tellShown(open.frame, true)
  }, [screens, base])
  // The frames told to draw the drawer alone, so each is told to stop once, and only those.
  const told = useRef(new Set<string>())
  const trak = placed?.drawer.trak
  const goal = placed?.drawer.goal
  useEffect(() => {
    for (const screen of screens.values())
      if (screen.base === drawerBase) {
        told.current.add(screen.base)
        tellDrawer(screen.frame, true, trak, goal)
      } else if (told.current.delete(screen.base)) tellDrawer(screen.frame, false)
  }, [screens, drawerBase, trak, goal])
  const reportOf = (project: RailProjectDto | undefined): FrameScreen | undefined => {
    const at = baseOf(project)
    return at === undefined ? undefined : screens.get(at)
  }
  const screen = reportOf(selected)
  return {
    search: screen === undefined ? undefined : () => askSearch(screen.frame),
    wide: drawerBase !== undefined && wide.get(drawerBase) === true,
    reportOf,
  }
}
