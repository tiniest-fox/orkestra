/**
 * The seam between a host's page and the project frames it draws over its pane — the one
 * file in `client/` that calls `postMessage` across them.
 *
 * **One phone header has to span two documents.** The project picker is the host page's,
 * since the page holds every project and the sheet; search is the frame's, since the
 * palette searches that project's traks and files. So the page draws the whole header
 * and the frame draws none, and the two say what each needs here: the frame tells the
 * page it is there, and the page tells the frame whether it is drawing that header and
 * asks it to open search.
 *
 * **The frame stands its bar down on the page's word, never on its own width.** The page
 * draws its header below its own breakpoint, and beside the rail the frame is 48px
 * narrower than the page — so a frame that judged by itself would draw no bar in a window
 * 640–687px wide, where the page draws none either and the list loses search.
 *
 * **The frames share one back stack with the page, and each other.** A frame's history is
 * joined to the top window's, so two frames each holding a screen over their list would
 * be two steps back, the first one moving a frame nobody can see. So each frame says
 * whether it holds that entry (`held`), and the page tells each whether it is shown: a
 * hidden frame gives its entry up (`release` in `backStack.ts`), and the shown one takes
 * one only once no other frame holds one (`reclaim`). The page waits for the release
 * because both are moves on one history, and a push landing before a pending back would
 * be the entry that back removes.
 *
 * **A host's page may show one frame's drawer alone, over its own pane.** The page
 * says so (`tellDrawer`, `orkestra:drawer`): the frame then draws only its drawer, filling
 * the frame, and opens the trak or the goal the page names. Every frame says which trak or
 * which goal its drawer holds and whether the drawer is wide (`tellOpen`, `orkestra:open`),
 * since the page sizes the frame's box to the drawer and closes it when the drawer closes.
 * In that mode the frame also hands `j` and `k` to the page (`tellStep`, `orkestra:step`),
 * which owns the order a person steps in. Each is inert on a page that never asks.
 *
 * **The page may be covering the frame until it has something to show.** While a project
 * starts, unless its own page can be drawn early, the page draws a waiting screen over the frame, and lifts it when the frame's
 * report says it has `drawn` the screen it was opened at. A client from before that field is
 * read as drawn on its first report, so the cover never stays for a frame that cannot say.
 * A covered frame is still told it is shown, or it would send nothing and never draw.
 *
 * Both ends are this origin's own client, so every message is sent to and accepted from
 * this origin alone, and decoded before it is believed. A field a newer end sends is
 * optional on the other, because each project's engine serves its own client, which can
 * be older than the host's page. A client that knows no goals reports one as a closed drawer.
 */

import { Schema } from "effect"
import { basePath } from "../base"

const ScreenMessage = Schema.Struct({
  type: Schema.Literal("orkestra:screen"),
  base: Schema.String,
  // Optional: each project's engine serves its own client, which can be older than the
  // host's page, and a frame that never says it holds an entry is read as holding none.
  held: Schema.optional(Schema.Boolean),
  // Optional for the same reason: a frame that never says it has drawn is read as drawn.
  drawn: Schema.optional(Schema.Boolean),
})
const SearchMessage = Schema.Struct({
  type: Schema.Literal("orkestra:search"),
})
const HeaderMessage = Schema.Struct({
  type: Schema.Literal("orkestra:header"),
  drawn: Schema.Boolean,
})

const ShownMessage = Schema.Struct({
  type: Schema.Literal("orkestra:shown"),
  shown: Schema.Boolean,
})

const DrawerMessage = Schema.Struct({
  type: Schema.Literal("orkestra:drawer"),
  only: Schema.Boolean,
  /** The trak to open in the drawer; with no trak and no goal the frame stays where it is. */
  trak: Schema.optional(Schema.String),
  /** The goal to open in the drawer. Read only where `trak` is absent. */
  goal: Schema.optional(Schema.String),
})

const OpenMessage = Schema.Struct({
  type: Schema.Literal("orkestra:open"),
  base: Schema.String,
  /** The trak the drawer holds; absent while it holds a goal, and once it is closed. */
  trak: Schema.optional(Schema.String),
  /** The goal the drawer holds; absent while it holds a trak, and once it is closed. */
  goal: Schema.optional(Schema.String),
  wide: Schema.optional(Schema.Boolean),
})

const StepMessage = Schema.Struct({
  type: Schema.Literal("orkestra:step"),
  base: Schema.String,
  step: Schema.Literal("next", "previous"),
})

const isScreen = Schema.is(ScreenMessage)
const isShown = Schema.is(ShownMessage)
const isSearch = Schema.is(SearchMessage)
const isHeader = Schema.is(HeaderMessage)
const isDrawer = Schema.is(DrawerMessage)
const isOpen = Schema.is(OpenMessage)
const isStep = Schema.is(StepMessage)

/** Which way a person stepped from a drawer shown alone. */
export type Step = typeof StepMessage.Type.step

/** Whether this page is drawn inside another — a host's frame. */
export const framed = (): boolean => window.parent !== window

/**
 * The name the host's page gives a frame it mounts under its phone header before the project's
 * engine answers. Nothing covers such a frame, so its first paint must already draw no bar:
 * a frame that waited for `orkestra:header` would show two headers, and then jump up by one.
 */
export const UNDER_HEADER = "orkestra-under-header"

/** Whether this frame opened under the page's header; what the page says after it decides. */
export const openedUnderHeader = (): boolean => framed() && window.name === UNDER_HEADER

/**
 * Whether the host's page shows this frame. `true` until the page says otherwise, which is
 * also the answer for a page that is not framed: a frame is mounted only as its
 * project is selected or placed in the drawer, so it opens shown.
 */
let shown = true

const shownWatchers = new Set<() => void>()

/** Whether the host's page shows this frame — read by `backStack.ts` and `api/seen.ts`. */
export const frameShown = (): boolean => shown

/** Call `onChange` each time `frameShown` changes its answer. Returns the unsubscribe. */
export const watchFrameShown = (onChange: () => void): (() => void) => {
  shownWatchers.add(onChange)
  return () => {
    shownWatchers.delete(onChange)
  }
}

/** Whether the host's page shows this frame's drawer alone — `false` until it says so. */
let drawerOnly = false

/** A key pressed here types rather than steers: a field, an input, a textarea, rich text. */
const inField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))

/** `j` and `k`, bare and outside a field, as the step each asks for. */
const stepOf = (event: KeyboardEvent): Step | undefined => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return undefined
  if (inField(event.target)) return undefined
  if (event.key === "j") return "next"
  if (event.key === "k") return "previous"
  return undefined
}

/**
 * Tell the host's page this frame is there, whether it holds an entry over the list on
 * the shared back stack, and whether it has drawn the screen it was opened at. An older
 * frame also sends `list`, which decoding ignores.
 */
export const tellScreen = (held: boolean, drawn: boolean): void => {
  const message: typeof ScreenMessage.Type = {
    type: "orkestra:screen",
    base: basePath(document.baseURI),
    held,
    drawn,
  }
  window.parent.postMessage(message, window.location.origin)
}

/** Tell the host's page which trak or goal this frame's drawer holds, and whether it is wide. */
export const tellOpen = (trak: string | undefined, wide: boolean, goal?: string): void => {
  const message: typeof OpenMessage.Type = {
    type: "orkestra:open",
    base: basePath(document.baseURI),
    wide,
    ...(trak === undefined ? {} : { trak }),
    ...(goal === undefined ? {} : { goal }),
  }
  window.parent.postMessage(message, window.location.origin)
}

/** Hand the host's page a step, pressed in a drawer shown alone. */
export const tellStep = (step: Step): void => {
  const message: typeof StepMessage.Type = {
    type: "orkestra:step",
    base: basePath(document.baseURI),
    step,
  }
  window.parent.postMessage(message, window.location.origin)
}

/** A step pressed while the drawer is shown alone, handed to the host's page. */
const keys = (event: KeyboardEvent): void => {
  const step = drawerOnly ? stepOf(event) : undefined
  if (step === undefined) return
  event.preventDefault()
  tellStep(step)
}

/** What the host's page asks of this frame — `watchHost`. */
export interface HostAsks {
  readonly onSearch: () => void
  readonly onHeader: (drawn: boolean) => void
  readonly onShown: (shown: boolean) => void
  /** Draw the drawer alone, or not; and the trak or the goal to open in it, where the page names one. */
  readonly onDrawer: (only: boolean, trak: string | undefined, goal: string | undefined) => void
}

/**
 * Every message from the host's page: a request to open search, whether the page is
 * drawing its phone header over this frame, whether it shows this frame — reported
 * only when that changes, and recorded for `frameShown` before `onShown` runs, since the
 * moves `onShown` makes read it — and whether it shows the drawer alone. The page repeats
 * itself, and a repeated hide must not go back twice.
 *
 * While the drawer is shown alone, `j` and `k` pressed outside a field are handed to the
 * page as steps — `tellStep`. Returns the unsubscribe.
 */
export const watchHost = ({ onSearch, onHeader, onShown, onDrawer }: HostAsks): (() => void) => {
  const listener = (event: MessageEvent<unknown>): void => {
    if (event.origin !== window.location.origin || event.source !== window.parent) return
    if (isSearch(event.data)) onSearch()
    if (isHeader(event.data)) onHeader(event.data.drawn)
    if (isDrawer(event.data)) {
      drawerOnly = event.data.only
      onDrawer(event.data.only, event.data.trak, event.data.goal)
    }
    if (isShown(event.data) && event.data.shown !== shown) {
      shown = event.data.shown
      onShown(shown)
      for (const changed of shownWatchers) changed()
    }
  }
  window.addEventListener("message", listener)
  document.addEventListener("keydown", keys)
  return () => {
    window.removeEventListener("message", listener)
    document.removeEventListener("keydown", keys)
  }
}

/** One frame that has spoken: its prefix — `frameBase` of its project's `href`. */
export interface FrameScreen {
  readonly base: string
  /** Whether it holds an entry over its list on the back stack the frames share. */
  readonly held: boolean
  /** Whether it has drawn the screen it was opened at — `true` for one too old to say. */
  readonly drawn: boolean
  /** The frame's window, which a search request is sent to. */
  readonly frame: Window
}

/** Which trak or goal one frame's drawer holds, as it reported it — `tellOpen`. */
export interface FrameOpen {
  readonly base: string
  /** Absent, as `goal` is, while the drawer is closed. */
  readonly trak: string | undefined
  readonly goal: string | undefined
  /** Its side panel is open, so it takes the wide drawer's width. */
  readonly wide: boolean
}

/** What the frames report to the host's page — `watchScreens`. */
export interface FrameReports {
  readonly onScreen: (screen: FrameScreen) => void
  readonly onOpen?: ((open: FrameOpen) => void) | undefined
  readonly onStep?: ((base: string, step: Step) => void) | undefined
}

/** Every screen, open drawer and step a frame reports, on the host's page. Returns the unsubscribe. */
export const watchScreens = ({ onScreen, onOpen, onStep }: FrameReports): (() => void) => {
  const listener = (event: MessageEvent<unknown>): void => {
    const source = event.source
    // `in` rather than `instanceof Window`: a frame's window is from another realm.
    if (event.origin !== window.location.origin || source === null || !("location" in source))
      return
    const data = event.data
    if (isScreen(data))
      onScreen({
        base: data.base,
        held: data.held ?? false,
        drawn: data.drawn ?? true,
        frame: source,
      })
    if (isOpen(data))
      onOpen?.({ base: data.base, trak: data.trak, goal: data.goal, wide: data.wide ?? false })
    if (isStep(data)) onStep?.(data.base, data.step)
  }
  window.addEventListener("message", listener)
  return () => {
    window.removeEventListener("message", listener)
  }
}

/**
 * The prefix a project's frame reports itself under: its `href`, which the host writes
 * relative to its own page, resolved against that page.
 */
export const frameBase = (href: string): string => basePath(new URL(href, document.baseURI).href)

/** Ask one frame to open its search. */
export const askSearch = (frame: Window): void => {
  const message: typeof SearchMessage.Type = { type: "orkestra:search" }
  frame.postMessage(message, window.location.origin)
}

/** Tell one frame whether this page is drawing its phone header over it. */
export const tellHeader = (frame: Window, drawn: boolean): void => {
  const message: typeof HeaderMessage.Type = { type: "orkestra:header", drawn }
  frame.postMessage(message, window.location.origin)
}

/**
 * Tell one frame whether this page shows it, which decides whether it may hold a back step
 * and whether it may send its engine anything — `api/seen.ts`.
 */
export const tellShown = (frame: Window, visible: boolean): void => {
  const message: typeof ShownMessage.Type = { type: "orkestra:shown", shown: visible }
  frame.postMessage(message, window.location.origin)
}

/**
 * Tell one frame whether this page shows its drawer alone, and the trak or the goal to open
 * in it. The frame opens a named one only when it differs from the last one named, so a page
 * repeating itself never reopens a drawer the person has closed.
 */
export const tellDrawer = (frame: Window, only: boolean, trak?: string, goal?: string): void => {
  const message: typeof DrawerMessage.Type = {
    type: "orkestra:drawer",
    only,
    ...(trak === undefined ? {} : { trak }),
    ...(goal === undefined ? {} : { goal }),
  }
  frame.postMessage(message, window.location.origin)
}
