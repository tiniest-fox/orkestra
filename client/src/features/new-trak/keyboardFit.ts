/**
 * The box above a phone's on-screen keyboard, or `undefined` where no keyboard is up.
 *
 * **The layout viewport does not shrink for the keyboard on iOS; the visual viewport
 * does.** A `fixed` region keeps its full height under the keyboard, so whatever sits low
 * in it is drawn behind the keys. The visual viewport is what the person can see: its
 * `offsetTop` is how far the browser panned to reveal the field, and its `height` is what
 * is left above the keys. A region placed at that top with that height is exactly the
 * visible part of the screen.
 *
 * **A zoomed page is not a keyboard.** Pinching also shrinks the visual viewport, and a
 * region fitted to it then would shrink with every pinch, so a scale away from 1 fits
 * nothing.
 */

/** What this reads of `window.visualViewport`. */
export interface Viewport {
  readonly height: number
  readonly offsetTop: number
  readonly scale: number
}

/** Where a fitted region goes, in CSS px from the layout viewport's top. */
export interface KeyboardFit {
  readonly top: number
  readonly height: number
}

/** Less than this between the two viewports is a toolbar settling, not a keyboard. */
const KEYBOARD_PX = 80

export const keyboardFit = (viewport: Viewport, layoutHeight: number): KeyboardFit | undefined =>
  Math.abs(viewport.scale - 1) > 0.01 || layoutHeight - viewport.height < KEYBOARD_PX
    ? undefined
    : { top: viewport.offsetTop, height: viewport.height }
