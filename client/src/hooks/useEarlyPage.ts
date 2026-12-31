/**
 * A page drawn before its engine answers, from lists its host already held — the
 * `useProjectStart` slot. This file keeps where the start stands, the handed lists no live
 * answer has replaced yet, and which answers have come.
 *
 * **Two rules run one way.** Whether a page is early is decided at its first render, so a page
 * that began without lists stays ordinary; and the first `ready` is final, so an answer the
 * host gives after it changes nothing.
 *
 * **A handed list is a fallback beside a query's own answer, never in the query cache.**
 * `setQueryData` or `initialData` would mark old data as the engine's and could write it to
 * storage, and `placeholderData` disappears when the read fails. The first live answer drops
 * the handed part here for good, so a later eviction from the cache cannot bring it back.
 *
 * **Only a request this page sent counts as an answer**, never data that enters the cache
 * another way: `main.tsx` restores the forge's answers from this browser's storage, and one of
 * those can be older than what the host handed over.
 *
 * **`useAnswered` is what turns a control on**: whether the engine itself has answered for the
 * part the control acts on. `useEarly` is the same answer as a control draws it. An opened trak needs no such question, since nothing is handed
 * over for its detail: its own query having data is the answer.
 *
 * **A module store rather than state in a component**, for `usePalette`'s reason: the bar, the
 * gate and the list all read it. `useStartingPage` is its one writer, called by `AppChrome`,
 * which clears it on unmount.
 *
 * Kind `hook`: no JSX, and it asks for nothing.
 */

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react"
import { notifyManager, useQueryClient } from "@tanstack/react-query"
import type { Query, QueryCacheNotifyEvent, QueryKey } from "@tanstack/react-query"
import { holdForStart } from "../api/seen"
import { registerWorker } from "../api/worker"
import type { Early, EarlyControls } from "../format/early"
import { queryKeys } from "../queryCache"
import { type HandedLists, type ProjectStart, useProjectStart } from "../slots"

/** What the engine answers for by itself; `forge` stands for the remembered pulls as well. */
export type HandedPart = Exclude<keyof HandedLists, "pulls" | "files">

export interface EarlyPage {
  readonly stand: ProjectStart["stand"]
  readonly name: string
  readonly failure: ProjectStart["failure"]
  /** The handed lists, without each part the engine has since answered for. */
  readonly handed: Partial<HandedLists>
  /** The parts the engine has answered for, handed over or not. */
  readonly answered: ReadonlySet<HandedPart>
}

const partOf = (key: QueryKey): HandedPart | undefined => {
  switch (key[0]) {
    case queryKeys.traks[0]:
      return "list"
    case queryKeys.goals[0]:
      return "goals"
    case queryKeys.agents[0]:
      return "agents"
    case queryKeys.pullRequests([])[0]:
      return "forge"
    case queryKeys.git[0]:
      return "git"
    case queryKeys.usage[0]:
      return "usage"
    case queryKeys.projectProcesses[0]:
      return "processes"
    default:
      return undefined
  }
}

/** The trak whose uncommitted files an answer under `key` counts; none for one file's diff. */
const countedTrak = (key: QueryKey): unknown => {
  const [root, , slice] = queryKeys.changes("", "uncommitted")
  return key[0] === root && key[2] === slice && key[3] !== "file" ? key[1] : undefined
}

/** The page once the engine has answered under `key`; the same page where that changes nothing. */
export const afterAnswer = (page: EarlyPage, key: QueryKey): EarlyPage => {
  const { handed, answered } = page
  const part = partOf(key)
  if (part !== undefined) {
    if (answered.has(part)) return page
    return {
      ...page,
      answered: new Set([...answered, part]),
      handed: {
        ...handed,
        [part]: undefined,
        ...(part === "forge" ? { pulls: undefined } : {}),
      },
    }
  }
  const trak = countedTrak(key)
  const files = handed.files?.filter(([id]) => id !== trak)
  return files?.length === handed.files?.length ? page : { ...page, handed: { ...handed, files } }
}

/** The page once its host has answered `start`; the same page where that changes nothing. */
export const afterStart = (page: EarlyPage, start: ProjectStart | undefined): EarlyPage => {
  if (start === undefined || page.stand === "ready") return page
  const { stand, name, failure } = start
  const same =
    stand === page.stand &&
    name === page.name &&
    failure?.reason === page.failure?.reason &&
    failure?.output === page.failure?.output
  return same ? page : { ...page, stand, name, failure }
}

/** The page a host's first answer opens; `undefined` for an ordinary page. */
export const openedBy = (start: ProjectStart | undefined): EarlyPage | undefined =>
  start?.lists === undefined
    ? undefined
    : {
        stand: start.stand,
        name: start.name,
        failure: start.failure,
        handed: start.lists,
        answered: new Set(),
      }

let page: EarlyPage | undefined
const listeners = new Set<() => void>()

const subscribe = (onChange: () => void): (() => void) => {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

const notify = (): void => {
  for (const listener of listeners) listener()
}

const open = (start: ProjectStart | undefined): boolean => {
  page = openedBy(start)
  return page !== undefined
}

/** The page as it stands, or `undefined` for an ordinary page. An early page stays one. */
export const useEarlyPage = (): EarlyPage | undefined => useSyncExternalStore(subscribe, () => page)

/**
 * Whether the engine itself has answered for `part`, so that a control acting on it may be on.
 * Always true on an ordinary page, whose controls appear with their data.
 */
export const useAnswered = (part: HandedPart): boolean => {
  const early = useEarlyPage()
  return early === undefined || early.answered.has(part)
}

const earlyOf = (early: EarlyPage, part: HandedPart): Early =>
  early.answered.has(part) ? "live" : "waiting"

/** How a control that acts on `part` stands on an early page; `undefined` on an ordinary one. */
export const useEarly = (part: HandedPart): Early | undefined => {
  const early = useEarlyPage()
  return early === undefined ? undefined : earlyOf(early, part)
}

/** The same for every part the list page's views act on, to hand down as one prop. */
export const useEarlyControls = (): EarlyControls | undefined => {
  const early = useEarlyPage()
  if (early === undefined) return undefined
  return {
    list: earlyOf(early, "list"),
    goals: earlyOf(early, "goals"),
    git: earlyOf(early, "git"),
    processes: earlyOf(early, "processes"),
  }
}

/** How long the bar's line and word take to go: `--animate-leave` in `styles.css`. */
const FADE_MS = 200

/** What the bar says of the start: `started` for as long as it fades. */
export type StartSaid = "starting" | "failed" | "started"

/**
 * What a bar says of the start of `of`; `undefined` once there is nothing to say. One that is
 * `ready` when the bar first names it never said it was starting, so nothing fades.
 */
export const useSaid = (
  stand: ProjectStart["stand"] | undefined,
  /** What the bar names, for one that may name another project next. */
  of = "",
): StartSaid | undefined => {
  const starting = stand !== undefined && stand !== "ready"
  // What the bar last said was starting or failed, until that has faded.
  const [said, setSaid] = useState(starting ? of : undefined)
  const next = starting ? of : said === of ? said : undefined
  if (next !== said) setSaid(next)
  const leaving = stand === "ready" && next !== undefined
  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => setSaid(undefined), FADE_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [leaving])
  if (next === undefined || stand === undefined) return undefined
  return stand === "ready" ? "started" : stand
}

/** What the bar says of this page's start. */
export const useStartSaid = (): StartSaid | undefined => useSaid(useEarlyPage()?.stand)

/**
 * Open the page from the host's answer and keep it current: hold every request until `ready`,
 * and drop each handed part as the engine answers for it. Called once, by `AppChrome`.
 *
 * **The gate closes in a layout effect**, because queries subscribe in passive effects, which
 * run later in the same commit. The service worker is registered here for the same reason:
 * its file is the engine's too, so it waits with everything else.
 */
export const useStartingPage = (): void => {
  const start = useProjectStart()
  const client = useQueryClient()
  // Written during the first render, so that the first paint already draws the lists.
  const [early] = useState(() => open(start))
  const stand = useEarlyPage()?.stand

  useLayoutEffect(() => {
    if (page === undefined) return
    const next = afterStart(page, start)
    if (next === page) return
    page = next
    notify()
  }, [start])

  useLayoutEffect(() => {
    if (!early) return undefined
    const hear = (key: QueryKey): void => {
      if (page === undefined) return
      const next = afterAnswer(page, key)
      if (next === page) return
      page = next
      // In the batch the queries' own readers redraw in, so no row is drawn from neither.
      notifyManager.schedule(notify)
    }
    // No look at what the cache already holds: this runs before any query has asked, so that is
    // restored. A restore adds a query or sets its state, and `setQueryData` succeeds `manual`.
    return client.getQueryCache().subscribe((event: QueryCacheNotifyEvent) => {
      if (event.type !== "updated" || event.action.type !== "success") return
      if (event.action.manual === true) return
      // oxlint-disable-next-line typescript/no-unsafe-assignment -- the event types its query at `any`
      const query: Query = event.query
      hear(query.queryKey)
    })
  }, [client, early])

  const waiting = stand !== undefined && stand !== "ready"
  useLayoutEffect(() => {
    if (!waiting) void registerWorker()
    holdForStart(waiting)
  }, [waiting])

  useLayoutEffect(
    () => () => {
      page = undefined
      holdForStart(false)
    },
    [],
  )
}
