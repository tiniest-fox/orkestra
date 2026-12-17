/**
 * On a phone, the box above the on-screen keyboard — `keyboardFit` says what it is — and a
 * callback ref for the node that must stay in view inside it.
 *
 * **The node kept in view is the field and its controls, not the field alone.** The
 * browser pans to reveal the focused field and stops there, so the run mode and the
 * auto-merge row under it stay behind the keys. Each time the box changes, the kept node
 * is scrolled to the nearest edge of the pane that shows it whole.
 *
 * **The layout viewport is `documentElement.clientHeight`, not `innerHeight`.** Safari on
 * iOS reports `innerHeight` from the visual viewport, so it shrinks with the keyboard, the
 * two heights agree, and no keyboard is ever seen. `clientHeight` on the root element is the
 * initial containing block's height, which neither the keyboard nor a zoom changes on iOS.
 * Where a browser does resize the layout viewport for the keyboard, the two heights agree,
 * nothing is fitted, and that is right: the `fixed` drawer has already shrunk with it.
 *
 * **No `visualViewport` means no keyboard**: happy-dom has none, and neither does a desk.
 *
 * **`keep` is a callback ref, not a `RefObject`**, so the scroll follows the node the page
 * actually drew rather than whatever a ref object held at the first effect.
 */

import { useEffect, useState } from "react"
import type { KeyboardFit } from "./keyboardFit"
import { keyboardFit } from "./keyboardFit"

export interface KeyboardFitting {
  readonly fit: KeyboardFit | undefined
  readonly keep: (node: HTMLElement | null) => void
}

export const useKeyboardFit = (phone: boolean): KeyboardFitting => {
  const [fit, setFit] = useState<KeyboardFit | undefined>(undefined)
  const [node, keep] = useState<HTMLElement | null>(null)
  useEffect(() => {
    // `?? null` because happy-dom leaves it `undefined`, which its type does not admit.
    const viewport = window.visualViewport ?? null
    if (!phone || viewport === null) return undefined
    const read = (): void => {
      const next = keyboardFit(viewport, document.documentElement.clientHeight)
      // A fresh object per event would re-render on every scroll tick of the pan.
      setFit((now) => (now?.top === next?.top && now?.height === next?.height ? now : next))
    }
    read()
    viewport.addEventListener("resize", read)
    viewport.addEventListener("scroll", read)
    return () => {
      viewport.removeEventListener("resize", read)
      viewport.removeEventListener("scroll", read)
      setFit(undefined)
    }
  }, [phone])
  // After the region has been drawn at its new height, so the pane it scrolls is the
  // fitted one.
  useEffect(() => {
    if (fit !== undefined) node?.scrollIntoView({ block: "nearest" })
  }, [fit, node])
  return { fit, keep }
}
