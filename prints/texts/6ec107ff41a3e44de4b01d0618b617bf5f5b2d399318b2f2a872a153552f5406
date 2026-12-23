/**
 * Where a reader is in the diff and what they have folded — held once, because two
 * layouts draw the same list. The desktop's `ChangeList` and the phone's `ChangeStack`
 * are one set of rules about scrolling, jumping and folding, differing only in what is
 * around the cards; a second copy would be two ideas of *the file you are reading*.
 *
 * **Fold state is what the reader has *changed*, not what is folded.** Deleted, binary and
 * over-cap files open folded, and that is a fact about the file — so a poll that brings a
 * new deleted file folds it, while a card the reader opened by hand stays open. Holding the
 * folded set directly would get exactly one of those right.
 *
 * Three effects. One is the landing: a change map's Open in Changes asks for a file before
 * this list exists, so the jump can only happen once the cards have mounted. One watches
 * which cards have come within a screen of the scroller's view — `near` — which is what
 * lets a card ask for its lines and colour them only once someone is about to read it.
 * The third holds a jump in place — `usePin`. Everything else fires from a scroll or a
 * press the caller wires up.
 */

import type { RefObject } from "react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { FileChangeDto } from "../../../api/types"
import { initiallyFolded } from "./changes"

/** How far below the top of the diff a card may start and still count as the one you are
 *  reading. A card whose header has just cleared the top edge is the honest answer. */
const AT_TOP_PX = 8

/**
 * How far past the scroller's view a card counts as near: one more screen below and above,
 * so its lines are asked for while the reader is still a screen away from them.
 */
const NEAR_MARGIN = "100% 0px"

/** Scrolls the diff rather than the node: `scrollIntoView` walks every ancestor, and one of
 *  them is the drawer, which would move the whole trak under the reader. `false` where the
 *  card is not there to scroll to. */
const jump = (scroller: HTMLDivElement | null, card: HTMLElement | undefined): boolean => {
  if (scroller === null || card === undefined) return false
  scroller.scrollTop += card.getBoundingClientRect().top - scroller.getBoundingClientRect().top
  return true
}

/** What a reader does to move the diff themselves, as opposed to a jump moving it. */
const BY_HAND = ["wheel", "touchstart", "pointerdown", "keydown"] as const

/**
 * The file a jump went to, held at the top of the scroller until the reader moves it by
 * hand.
 *
 * **A jump lands before the cards around it have their lines.** Cards the summary deferred
 * are short until their lines arrive, so a jump near the end stops wherever the short list
 * runs out of room, and every card that fills in above or below it afterwards moves the
 * picked file again — down past the view, as the cards above it grow. So the jump is made
 * again each time a card changes size, until the reader scrolls, presses or types in the
 * diff. A scroll event cannot be what releases it: the jump's own scrolling fires one.
 *
 * `observe` and `unobserve` are what `hold` hands each card's node to.
 */
const usePin = (
  box: RefObject<HTMLDivElement | null>,
  cards: RefObject<Map<string, HTMLElement>>,
): {
  readonly pinnedRef: RefObject<string | undefined>
  readonly sizesRef: RefObject<ResizeObserver | undefined>
} => {
  const pinned = useRef<string | undefined>(undefined)
  const sizes = useRef<ResizeObserver | undefined>(undefined)
  useEffect(() => {
    const scroller = box.current
    const follow = new ResizeObserver(() => {
      if (pinned.current !== undefined) jump(box.current, cards.current.get(pinned.current))
    })
    for (const card of cards.current.values()) follow.observe(card)
    sizes.current = follow
    const release = (): void => {
      pinned.current = undefined
    }
    for (const name of BY_HAND) scroller?.addEventListener(name, release, { passive: true })
    return () => {
      follow.disconnect()
      sizes.current = undefined
      for (const name of BY_HAND) scroller?.removeEventListener(name, release)
    }
  }, [box, cards])
  return { pinnedRef: pinned, sizesRef: sizes }
}

interface ChangeReading {
  /** The path of the file under the top of the scroller — the first file before anyone
   *  scrolls or presses. `undefined` only with no files at all. */
  readonly at: string | undefined
  /** The scroller the cards live in, whichever layout owns it. */
  readonly box: RefObject<HTMLDivElement | null>
  /** Hands a card's node in, so a jump can reach it and the measure can read it. */
  readonly hold: (path: string, node: HTMLElement | null) => void
  /** Call from the scroller's own `onScroll`. */
  readonly measure: (scroller: HTMLDivElement) => void
  /** Scroll the diff to a file's card. */
  readonly go: (path: string) => void
  readonly folded: (path: string) => boolean
  readonly fold: (path: string) => void
  /**
   * Whether the card has come within a screen of the view. **Once near, always near**: a
   * card scrolled past keeps the lines and the colour it was given, rather than asking and
   * colouring again every time the reader scrolls back.
   */
  readonly near: (path: string) => boolean
}

/**
 * `landing` is a file to jump to as the list mounts, and `onLanded` is told once it has —
 * so a later press of the picker, which remounts the list, does not jump there again.
 */
export const useChangeReading = (
  files: readonly FileChangeDto[],
  landing: string | undefined,
  onLanded: () => void,
): ChangeReading => {
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set())
  /** Which file the reader has scrolled or pressed to, or `undefined` before either. */
  const [seen, setSeen] = useState<string | undefined>(undefined)
  const box = useRef<HTMLDivElement>(null)
  const cards = useRef(new Map<string, HTMLElement>())
  const [nearby, setNearby] = useState<ReadonlySet<string>>(new Set())
  const watcher = useRef<IntersectionObserver | undefined>(undefined)
  const pathOf = useRef(new WeakMap<Element, string>())
  const { pinnedRef, sizesRef } = usePin(box, cards)

  // Rooted at the scroller rather than the viewport: a margin on the viewport does not reach
  // past the scroller's own clipping, so a card just below the fold would never be near.
  useEffect(() => {
    const watch = new IntersectionObserver(
      (entries) => {
        const came = entries.flatMap((entry) => {
          const path = pathOf.current.get(entry.target)
          return entry.isIntersecting && path !== undefined ? [path] : []
        })
        setNearby((held) =>
          came.every((path) => held.has(path)) ? held : new Set([...held, ...came]),
        )
      },
      { root: box.current, rootMargin: NEAR_MARGIN },
    )
    for (const card of cards.current.values()) watch.observe(card)
    watcher.current = watch
    return () => {
      watch.disconnect()
      watcher.current = undefined
    }
  }, [])

  const folds = initiallyFolded(files)

  const go = (path: string): void => {
    if (!jump(box.current, cards.current.get(path))) return
    pinnedRef.current = path
    setSeen(path)
  }

  // Layout rather than passive, so the first frame painted is already at the file. The
  // cards' refs are attached by then: React sets refs before it runs layout effects.
  // Refreshed in a layout effect declared first, so it has run by the time the jump reads it.
  const landed = useRef(onLanded)
  useLayoutEffect(() => {
    landed.current = onLanded
  })
  useLayoutEffect(() => {
    if (landing === undefined) return
    if (jump(box.current, cards.current.get(landing))) {
      pinnedRef.current = landing
      setSeen(landing)
    }
    landed.current()
  }, [landing, pinnedRef])

  return {
    at: seen ?? files[0]?.path,
    box,
    hold: (path, node) => {
      const was = cards.current.get(path)
      if (was === node) return
      if (was !== undefined) {
        watcher.current?.unobserve(was)
        sizesRef.current?.unobserve(was)
      }
      if (node === null) cards.current.delete(path)
      else {
        cards.current.set(path, node)
        pathOf.current.set(node, path)
        watcher.current?.observe(node)
        sizesRef.current?.observe(node)
      }
    },
    /** The last card whose top has reached the top of the scroller — which is the one
     *  whose lines fill it, rather than the first one merely still visible. **Not while a
     *  jump is held**: the picked file is the one being read, even where the scroller ran
     *  out of room and stopped it below the top, and the index and the pill name it. */
    measure: (scroller) => {
      if (pinnedRef.current !== undefined) return
      const edge = scroller.getBoundingClientRect().top + AT_TOP_PX
      let here: string | undefined
      for (const file of files) {
        const card = cards.current.get(file.path)
        if (card !== undefined && card.getBoundingClientRect().top <= edge) here = file.path
      }
      setSeen(here ?? files[0]?.path)
    },
    go,
    folded: (path) => folds.has(path) !== toggled.has(path),
    fold: (path) => {
      setToggled((held) => {
        const next = new Set(held)
        if (!next.delete(path)) next.add(path)
        return next
      })
    },
    near: (path) => nearby.has(path),
  }
}
