/**
 * Whether a node has scrolled away above the top of the box that scrolls it — the
 * Compose thread asking whether its standing card is out of sight, to float the card's
 * head at the top.
 *
 * **Above, not merely out of view.** A card below the fold is one the reader has not
 * reached, and its head floating at the top would be a header for something under it.
 *
 * A hook rather than an effect in the view: an `IntersectionObserver` is a subscription,
 * and it reads the box that scrolls, which is another component's node.
 */

import { useEffect, useState } from "react"

/** The nearest ancestor that scrolls, which is the box the node leaves — `null` for the page. */
const scroller = (node: HTMLElement): HTMLElement | null => {
  for (let at = node.parentElement; at !== null; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at)
    if (overflowY === "auto" || overflowY === "scroll") return at
  }
  return null
}

export const useGoneAbove = (node: HTMLElement | null): boolean => {
  // An answer kept beside the node it is about, so a node gone or replaced reads as not
  // above without the effect having to clear it first.
  const [seen, setSeen] = useState<{ readonly node: HTMLElement; readonly above: boolean }>()
  useEffect(() => {
    // happy-dom has no observer, and a card that never floats its head is the safe answer.
    if (node === null || typeof IntersectionObserver === "undefined") return undefined
    const setAbove = (above: boolean): void => {
      setSeen({ node, above })
    }
    const watching = new IntersectionObserver(
      ([entry]) => {
        if (entry === undefined) return
        const top = entry.rootBounds?.top ?? 0
        setAbove(!entry.isIntersecting && entry.boundingClientRect.bottom <= top)
      },
      { root: scroller(node) },
    )
    watching.observe(node)
    return () => {
      watching.disconnect()
    }
  }, [node])
  return seen !== undefined && seen.node === node && seen.above
}
