/**
 * How a control looks on a page drawn before its engine answers. `waiting` until the engine
 * itself has answered for what the control acts on, and `live` after; an ordinary page has
 * neither, and its controls keep the classes they always had. `hooks/useEarlyPage` answers it.
 *
 * **A waiting control says nothing about why**, on hover or on a press: it is `disabled`, and
 * for a `Link` that is the router's own `disabled`, which drops the `href` and so the tab stop.
 * The element stays the same one as it turns on, which is what lets it fade.
 */

export type Early = "waiting" | "live"

/** One answer per part of the list page that a control acts on. */
export type EarlyControls = Readonly<Record<"list" | "goals" | "git" | "processes", Early>>

/* `!`, because each control brings a `transition-colors` of its own that would win. The colors
 * stay in the list, so its hover still moves. */
const FADE = "transition-[opacity,color,background-color,border-color]! duration-200!"

export const earlyLook = (early: Early | undefined): string => {
  if (early === undefined) return ""
  return early === "waiting" ? `${FADE} cursor-not-allowed opacity-45` : FADE
}

/** The same for a cell or a tab with no plate, whose hover would otherwise still build one. */
export const earlyCell = (early: Early | undefined): string =>
  early === "waiting" ? `${earlyLook(early)} hover:bg-transparent!` : earlyLook(early)
