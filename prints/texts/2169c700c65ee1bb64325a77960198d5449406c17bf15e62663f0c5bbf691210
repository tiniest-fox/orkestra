/**
 * This page's half of the header a host's page draws over it on a phone — `api/frame.ts`
 * says why the header spans two documents, and why the bar stands down on the page's word.
 *
 * Inside a host's frame it tells the page it is there, again whenever it takes or gives up
 * an entry over the list and once it has drawn its first screen, and opens the palette when
 * the page's search press asks. Answers whether the page has said it draws the header over
 * this one, which is what the app bar reads to stand down — `false` until it says so, by its
 * message or by the name it mounted the frame under, so a page that never speaks leaves the
 * bar drawn.
 *
 * It also keeps this frame's share of the back stack the frames have in common: it says
 * whether it holds an entry over the list, and gives that entry up when the page hides it
 * and takes one back when the page shows it again or shows its drawer alone — `api/frame.ts`
 * says why.
 *
 * **And it keeps the drawer-only mode a host's page may ask for**: it tells the page which
 * trak or goal the drawer holds and whether it is wide, opens the one the page names, and answers
 * whether the drawer is shown alone, which the chrome and the list read to draw nothing but
 * it. `data-drawer-only` on the root is what `styles.css` widens the drawer to the frame by.
 *
 * Kind `hook`: no JSX, and nothing fetched.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useMatch, useRouter, useRouterState } from "@tanstack/react-router"
import { framed, openedUnderHeader, tellOpen, tellScreen, watchHost } from "../api/frame"
import { reclaim, release } from "../backStack"
import { setPaletteOpen } from "./usePalette"
import { useScreenDrawn } from "./useScreenDrawn"
import { useWideDrawer } from "./useWideDrawer"

/** Read once: a page does not move between being framed and not. */
const inFrame = framed()

let only = false
const listeners = new Set<() => void>()

const subscribe = (onChange: () => void): (() => void) => {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

const setOnly = (next: boolean): void => {
  if (next === only) return
  only = next
  document.documentElement.toggleAttribute("data-drawer-only", next)
  for (const listener of listeners) listener()
}

/** The trak open in the drawer, read off the route; absent on any other screen. */
export const useOpenTrak = (): string | undefined =>
  useMatch({ from: "/shell/traks/$id", shouldThrow: false })?.params.id

/** The goal open in the drawer, read off the route; absent on any other screen. */
const useOpenGoal = (): string | undefined =>
  useMatch({ from: "/shell/goals/$id", shouldThrow: false })?.params.id

/** `true` while a host's page shows this frame's drawer alone. */
export const useDrawerOnly = (): boolean => useSyncExternalStore(subscribe, () => only)

export interface HostFrame {
  /** The host's page draws its phone header over this frame. */
  readonly covered: boolean
  /** The host's page shows this frame's drawer alone. */
  readonly only: boolean
}

export const useHostFrame = (): HostFrame => {
  const router = useRouter()
  const held = useRouterState({ select: (s) => s.location.state.overList === true })
  const trak = useOpenTrak()
  const goal = useOpenGoal()
  const wide = useWideDrawer()
  const drawn = useScreenDrawn(trak, goal)
  const [covered, setCovered] = useState(openedUnderHeader)
  // What the page last named, so a page repeating itself never reopens a closed drawer. Its
  // kind is kept with its id, so a goal named after a trak always reads as another one.
  const named = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (inFrame) tellScreen(held, drawn)
  }, [held, drawn])
  // One effect for both, so a move between a trak and a goal is one report of the new one:
  // a report of neither says the drawer closed, and the host closes its own on it.
  useEffect(() => {
    if (inFrame) tellOpen(trak, wide, goal)
  }, [trak, goal, wide])
  // Listened for whether framed or not: only a parent's message is believed, and a page
  // with no parent is its own, which never sends one.
  useEffect(
    () =>
      watchHost({
        onSearch: () => setPaletteOpen(true),
        onHeader: setCovered,
        onShown: (shown) => {
          if (shown) reclaim(router.history, router.basepath)
          else release(router.history, router.basepath)
        },
        onDrawer: (next, trakId, goalId) => {
          setOnly(next)
          if (!next) {
            named.current = undefined
            return
          }
          // The drawer shown alone holds one marked entry over its list, so the browser's
          // Back closes it. A frame that navigated from its list already has one; a frame
          // mounted at its trak or goal has none, and its `shown` never changed to take one.
          // `reclaim` does nothing on the list or on a marked entry.
          const hold = (): void => reclaim(router.history, router.basepath)
          const id = trakId ?? goalId
          const to = trakId === undefined ? "/goals/$id" : "/traks/$id"
          if (id === undefined || `${to} ${id}` === named.current) {
            hold()
            return
          }
          named.current = `${to} ${id}`
          void router.navigate({ to, params: { id } }).then(hold)
        },
      }),
    [router],
  )
  return { covered, only: useDrawerOnly() }
}
