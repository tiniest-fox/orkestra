import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import type { Step } from "./api/frame"
import type { HostTransport } from "./api/rail"
import type { TrakListCopy } from "./api/trakListCopy"
import type {
  CliUsageDto,
  ForgeListingDto,
  GoalDto,
  GoalListDto,
  HostedProcessDto,
  HostGitDto,
  RailProjectDto,
  RailStateDto,
  TrakDetailDto,
  TrakListDto,
} from "./api/types"
import type { AgentMark } from "./format/glyph"
import type { Cli } from "./format/modelName"

// Where a host may draw something of its own into a public screen. Each slot is a
// component, or for the rail's host parts, a start's block and a project's start a hook whose
// answer draws nothing, and its public default draws nothing — or is `undefined`, where the screen around it reads differently
// with no press there, as `ServerConnect` is. A host's client build may redirect every import of this file to
// its own module, which exports the same names with the same props — so which file this
// is, the build decides.
// No registry and no lookup at runtime.

/**
 * `trak` where a step asked and `goal` where a goal's composer did, never both: each is
 * answered by its own owner, and either may be the one a host's fill is drawn for.
 */
export type ServerConnectProps = (
  | { readonly trak: TrakDetailDto; readonly goal?: undefined }
  | { readonly goal: GoalDto; readonly trak?: undefined }
) & {
  /** The server that was asked for, as the host's list named it. */
  readonly server: string
  /**
   * An answer is in flight, or something drives the trak or goal. **The host must not start a
   * sign-in while this is set**: `onConnected` does nothing then, so a sign-in finished
   * under it connects the account and leaves the request answered as it already was.
   */
  readonly disabled: boolean
  /** Connected is the answer in flight: the press draws its spinner. */
  readonly busy: boolean
  /** Called once the owner's sign-in completes; it answers the request as connected. */
  readonly onConnected: () => void
}

/**
 * The Connect press on a server request's card, beside Carry on without it. Only the
 * owner of the trak or goal is shown the card. A host draws it disabled while `disabled` is set, as the card
 * draws Carry on without it.
 *
 * **`undefined` rather than a component drawing nothing**, because the card has to know
 * whether there is a press: with one it asks *Connect your Slack account?*, and without it
 * *Carry on without Slack?*, the question its one remaining press answers. A component
 * returning `null` cannot say so, and a flag beside it is one a host can forget to set. The
 * public build has no host to sign anybody in, so there is no press.
 */
export const ServerConnect: ((props: ServerConnectProps) => ReactNode) | undefined = undefined

/**
 * The rail's and the launcher's transport on a page with no Orkestra.app bridge: a host's
 * HTTP API. Not a component or a hook but the transport itself, which `useRail`, `useRecents`
 * and `useOpenProject` hand to `api/rail.ts` and `api/launcher.ts`. The public build has no
 * host, so it answers nothing, and a page with no bridge says it could not read its projects.
 */
export const hostTransport: HostTransport | undefined = undefined

/**
 * The address of a person's picture, given their handle as `Avatar` receives it in `who`.
 * The host decides the address, which may be root-absolute on its own origin. Answering
 * `undefined` for a login, or the slot itself being `undefined`, means the disc draws the
 * person's initials. A plain function rather than a hook or a component, as `hostTransport`
 * is. The public build has no host to serve pictures through, so it draws initials.
 */
export const personPicture: ((login: string) => string | undefined) | undefined = undefined

/**
 * The host's id for the person signed in now, or `undefined` while it is not known. Read by
 * a project's own client and by the rail page, which must answer alike: the remembered trak
 * list is saved under this id and drawn only for it (`api/trakListCopy.ts`). A hook, because
 * a host may have to ask who it is. The public build has no host to name anybody, so no list
 * is ever remembered.
 */
export const useSignedInPerson = (): string | undefined => undefined

/** The host's presses on its own list that the public rail and pane make. */
export interface HostPresses {
  /** Open the repo search for the host's own list. */
  readonly search: () => void
  /** Ask before removing a project from the host. */
  readonly ask: (path: string) => void
  /** Boot a project held for a missing `.orkestra/`, making the empty folder. */
  readonly start: (path: string) => void
  /** Take a project held at Add off the host and delete its clone, with no confirm. */
  readonly cancel: (path: string) => void
  /** The project a start or a cancel is out for. */
  readonly answering: string | undefined
  /** Why the last start or cancel was refused, and the project it was for. */
  readonly answerSaid: { readonly path: string; readonly said: string } | undefined
  /** The host's open pane, its settings or another, gives way to a project being selected. */
  readonly closeSettings: () => void
  /** Open a tile's menu at a point, the page's own rather than the shell's. */
  readonly openMenu: (at: { readonly path: string; readonly x: number; readonly y: number }) => void
}

export interface HostRailArgs {
  /** The page is a host's rather than a window of Orkestra.app. */
  readonly host: boolean
  readonly rail: RailStateDto | undefined
  /** The rail is the phone's strip and sheet. */
  readonly phone: boolean
  /** An item in a tile's or a team's menu was chosen — the phone's sheet under it closes. */
  readonly onChosen: () => void
}

/**
 * One project's drawer, shown alone over the pane while no project is selected — a host's
 * page that lists traks and goals across projects and opens one where the person already is.
 * It holds a trak or a goal, one at a time, so a host names one of the two.
 * The project's frame is placed in the drawer's box, the pane stays drawn and pressable
 * beside it on a desk, and `strip` is drawn above the box at its width. A project starting or
 * asleep draws the waiting screen in the box until its frame has drawn, and one whose start
 * failed draws the failure there.
 */
export interface HostDrawer {
  /** The project whose drawer is shown — a rail project's `path`. */
  readonly path: string
  /** The trak the frame opens. */
  readonly trak?: string | undefined
  /** The goal the frame opens. Ignored while `trak` is set. */
  readonly goal?: string | undefined
  /** The host's own band above the box, which sizes itself; the box moves down by it. */
  readonly strip: ReactNode
  /**
   * The frame said which trak or which goal its drawer holds, and whether it is wide. **Both
   * are `undefined` once it closed**, so `trak` alone being `undefined` is not a closed drawer:
   * a person can follow a link from a trak to its goal.
   */
  readonly onDrawerOpen: (
    path: string,
    trak: string | undefined,
    wide: boolean,
    goal: string | undefined,
  ) => void
  /** `j` or `k` was pressed in the frame's drawer. */
  readonly onDrawerStep: (path: string, step: Step) => void
}

/** What the rail draws of a host's own: its presses, role, teams, overlays, settings and panes. */
export interface HostRail {
  /** The host's presses on its list; absent where the page is not a host's. */
  readonly presses: HostPresses | undefined
  /** The device may add to the host's own list — an admin, on a host with no teams' groups. */
  readonly add: boolean
  /** Whether the device acts as an admin of the project at `path`, which offers it Remove and Start. */
  readonly adminFor: (path: string | undefined) => boolean
  /** The rail's tiles grouped by team, each drawn by `tile`; absent for the plain list. */
  readonly tiles: ((tile: (project: RailProjectDto) => ReactNode) => ReactNode) | undefined
  /**
   * The phone sheet's list grouped by team, its rows and add rows drawn by the sheet's own `row`
   * and `add`; absent for the plain list.
   */
  readonly sections:
    | ((
        row: (project: RailProjectDto) => ReactNode,
        add: (label: string, press: () => void) => ReactNode,
      ) => ReactNode)
    | undefined
  /** A pane of the host's own is open in a project's place, its settings or another: no project is selected. */
  readonly open: boolean
  /** What the phone's strip calls the open pane. */
  readonly title: string | undefined
  /** The icon the phone's strip draws for the open pane, beside `title`; `undefined` for the settings gear. */
  readonly icon: LucideIcon | undefined
  /** What is drawn in the project's place while `open` is set. */
  readonly pane: ReactNode
  /**
   * The host's overlays over the whole page — the repo search, a tile's or a team's menu, the
   * remove it confirms, and the questions a save, a copy or a revoke asks first. Drawn after
   * the phone's sheet, so a menu opened from it draws over it.
   */
  readonly overlays: ReactNode
  /** The rail's gear and the sheet's settings row; absent where there are no settings. */
  readonly gear: { readonly open: boolean; readonly onOpen: () => void } | undefined
  /**
   * What a host's empty window says in place of public's own words, drawn verbatim and only
   * while the host's list is empty; absent for public's.
   */
  readonly empty: { readonly title: string; readonly sentence: string } | undefined
  /** A project's drawer shown alone over the pane; absent for none. */
  readonly drawer: HostDrawer | undefined
}

const NO_HOST: HostRail = {
  presses: undefined,
  add: false,
  adminFor: () => false,
  tiles: undefined,
  sections: undefined,
  open: false,
  title: undefined,
  icon: undefined,
  pane: null,
  overlays: null,
  gear: undefined,
  empty: undefined,
  drawer: undefined,
}

/**
 * The rail's host parts — the host's presses on its list, the device's role, the teams' groups,
 * the overlays, and the gear and the panes it opens. **One hook rather than several components**, because the rail reads them
 * in many places — the add tile, the pane, both lists, the overlays and the phone's title — and
 * the teams, the role and the settings decide one another. Only a host has any of them.
 */
export const useHostRail = (_args: HostRailArgs): HostRail => NO_HOST

/**
 * Why a start on one CLI would not run for this viewer in this project, in the host's own
 * words: a sentence, and the one action that fixes it. Public draws the sentence as text and
 * the action as a button opening `href` in a new tab, and adds no words of its own about why.
 */
export interface StartBlock {
  readonly sentence: string
  readonly action: { readonly label: string; readonly href: string }
}

/**
 * Whether a trak started on `cli` would run for this viewer, asked before anything starts:
 * `undefined` when it may go ahead, or the host's `StartBlock`. Public decides which CLI a
 * choice runs on and asks once per CLI — the host is told only the CLI, never an agent or a
 * model — and turns off every New Trak door, and every choice on its page,
 * that would only run on a blocked one.
 *
 * **A hook rather than a value**, because the answer may change while a page is open: a host
 * that asks again rerenders whatever called it, and every door turns back on without a
 * reload. The public build has no host and nothing to ask, so nothing is ever blocked.
 *
 * **`undefined` is a verdict, never "still asking".** A page reached with every choice
 * blocked turns back once, on the first render its lists have answered; a host whose answer
 * arrives after that leaves the page open with its message in the field's place instead.
 */
export const useStartBlock = (_cli: Cli): StartBlock | undefined => undefined

/**
 * The lists a host already holds of a project, which its page draws until the engine's own
 * answers replace them. **Only `list` is required**: a part left out draws as it does before
 * its first answer, never as an error.
 */
export interface HandedLists {
  readonly list: TrakListDto
  readonly goals?: GoalListDto | undefined
  /** Each agent's name and icon, which is all the list draws of one. */
  readonly agents?: readonly AgentMark[] | undefined
  /**
   * What the forge says about the branches of `list`'s finished traks. Its entries carry no
   * time, so an answer this browser stored outranks them; hand over `pulls` with it, which do.
   */
  readonly forge?: ForgeListingDto | undefined
  /** What the forge last said about each branch, and when. */
  readonly pulls?: TrakListCopy["pulls"] | undefined
  /** Each row's uncommitted file count, by trak id. */
  readonly files?: TrakListCopy["files"] | undefined
  readonly git?: HostGitDto | undefined
  readonly usage?: readonly CliUsageDto[] | undefined
  readonly processes?: readonly HostedProcessDto[] | undefined
}

/** Where a project's start stands, and what its page may draw until the engine answers. */
export interface ProjectStart {
  /** `ready` once the engine answers requests. It may go from `failed` back to `starting`. */
  readonly stand: "starting" | "failed" | "ready"
  /** The project's name, as the host shows it. */
  readonly name: string
  /** Why the start failed, and the last lines the engine printed. Read only while `failed`. */
  readonly failure?: RailProjectDto["failure"]
  /** Absent for a page that waits for its engine as an ordinary page does. */
  readonly lists: HandedLists | undefined
}

/**
 * Where the start of this page's project stands, for a host that serves the page before the
 * project's engine answers. With lists, the page draws them at its first render, sends the
 * engine nothing until `ready`, and then becomes the live page without a reload —
 * `hooks/useEarlyPage.ts`. The host rerenders the page when the answer changes.
 *
 * **The first render decides, and the first `ready` is final.** A page whose first answer is
 * `undefined`, or has no lists, is an ordinary page for its whole life, since it has already
 * sent its requests. Lists handed over later are ignored, and so is any answer after `ready`.
 *
 * The public build has no host, so every page is an ordinary one.
 */
export const useProjectStart = (): ProjectStart | undefined => undefined
