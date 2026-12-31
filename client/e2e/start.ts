import type { Frame, Locator, Page } from "@playwright/test"
import { expect } from "@playwright/test"
import type { RailProjectDto, RailStateDto } from "@orkestra/shared/rail"
import type { TrakListDto } from "../src/api/types"
import type { ProjectStart } from "../src/slots"
import { GATED_ID, gated, MANY } from "./phone"

/**
 * A stand-in host for the two start specs: it hands a project's page its lists while the
 * engine "starts", unframed or in the rail page's frame, and holds back every answer the engine
 * gives until a spec releases it. Not a spec, so Playwright collects nothing from it.
 *
 * **The slot is filled by rewriting the module Vite serves**, as a host's build redirects it,
 * with the store the tier-2 tests fill it from (`src/projectStart.support.ts`). Each document
 * takes its first answer from the window, so its first render already has one. The rail arrives
 * over a fake bridge, as `rail.phone.spec.ts` has it.
 */

declare global {
  interface Window {
    /** The host's first answer for this document. */
    testStart?: ProjectStart
    /** Set by a spec: gone if the document was ever loaded again. */
    testMark?: string
  }
}

export const NAME = "harbor"
/** What the host remembers of the trak the spec opens, and what the engine then calls it. */
export const REMEMBERED = "Measure the old layout"
export const LIVE = "Measure the phone layout"
/** The row the live list files in another section. */
export const MOVED = "number 5"

const lists = (title: string, moved: boolean): TrakListDto => ({
  traks: [
    Object.assign({}, MANY[0], { id: GATED_ID, title }),
    ...MANY.slice(1).map((trak, i) =>
      moved && i === 3 ? Object.assign({}, trak, { state: { _tag: "Finished" as const } }) : trak,
    ),
  ],
  archived: 0,
})

const start = (stand: ProjectStart["stand"]): ProjectStart => ({
  stand,
  name: NAME,
  lists: { list: lists(REMEMBERED, false), goals: { goals: [] } },
  ...(stand === "failed"
    ? { failure: { reason: "The engine exited with code 1.", output: "Error: the port is taken" } }
    : {}),
})

const rail = (engine: RailProjectDto["engine"]): RailStateDto => ({
  projects: [{ path: "/srv/harbor", name: NAME, short: NAME, engine, href: "/", remembered: true }],
  host: true,
  selected: "/srv/harbor",
})

/** Where the rail has the engine while the page's own start stands so. */
const ENGINE = { starting: "starting", failed: "failed", ready: "started" } as const

export interface Started {
  /** The project's own document: the page, or the frame the rail page draws it in. */
  readonly view: Frame
  /** Every request the engine would have received, by path. */
  readonly asked: readonly string[]
  /** Every one of them that was not a read. */
  readonly wrote: readonly string[]
  /** Move the start on, in the page and on the rail. */
  readonly stand: (next: ProjectStart["stand"]) => Promise<void>
  /** Let the engine answer for the trak list, or for the opened trak. */
  readonly answer: (what: "list" | "trak") => void
}

const isEngine = (url: URL): boolean =>
  url.pathname.startsWith("/api/") || url.pathname === "/sw.js"

const ANSWERS: Readonly<Record<string, unknown>> = {
  "/api/goals": { goals: [] },
  "/api/traks": lists(LIVE, true),
  [`/api/traks/${GATED_ID}`]: { ...gated, id: GATED_ID },
  "/api/processes": { processes: [] },
}

/** Tell the rail page where the project's engine is. */
export const pushRail = (page: Page, engine: RailProjectDto["engine"]): Promise<void> =>
  page.evaluate((state) => {
    window.dispatchEvent(new CustomEvent("test:rail", { detail: state }))
  }, rail(engine))

/** The document in the project's frame, once it is there. */
export const framedView = async (page: Page): Promise<Frame> => {
  const frame = await page.locator(`iframe[title="${NAME}"]`).elementHandle()
  const view = await frame.contentFrame()
  if (view === null) throw new Error("the project has no frame")
  return view
}

export const openStarting = async (page: Page, framed: boolean): Promise<Started> => {
  const asked: string[] = []
  const wrote: string[] = []
  const list = Promise.withResolvers<void>()
  const trak = Promise.withResolvers<void>()

  page.on("request", (request) => {
    const url = new URL(request.url())
    if (!isEngine(url)) return
    asked.push(url.pathname)
    if (request.method() !== "GET") wrote.push(url.pathname)
  })
  await page.route(isEngine, async (route) => {
    const path = new URL(route.request().url()).pathname
    // Refused rather than passed on: the engine behind the proxy is real, and a write may spend.
    if (route.request().method() !== "GET")
      return route.fulfill({ status: 409, json: { _tag: "AtRest" } })
    if (path === "/api/traks") await list.promise
    if (path === `/api/traks/${GATED_ID}`) await trak.promise
    const answer = ANSWERS[path]
    return answer === undefined ? route.continue() : route.fulfill({ json: answer })
  })
  await page.route(/\/src\/slots\.tsx/u, async (route) => {
    // Without the condition, or Vite answers a cached module with an empty 304 (`rail.phone.spec.ts`).
    const { "if-none-match": _, ...headers } = await route.request().allHeaders()
    const response = await route.fetch({ headers })
    const source = await response.text()
    const filled = source.replace(
      "useProjectStart = () => undefined",
      "useNoStart = () => undefined",
    )
    expect(filled).not.toBe(source)
    await route.fulfill({
      response,
      body: `${filled}
import { setProjectStart, useFakeProjectStart } from "/src/projectStart.support.ts"
setProjectStart(window.testStart)
window.addEventListener("test:start", (event) => setProjectStart(event.detail))
export { useFakeProjectStart as useProjectStart }
`,
    })
  })
  await page.addInitScript(
    ([first, state]) => {
      window.testStart = first
      // Answered, because only some browsers here would draw the live list's one-time offer.
      window.localStorage.setItem("orkestra_push_dismissed", "1")
      if (window.parent !== window) return
      window.orkestraRail = {
        state: () => Promise.resolve(state),
        onState: (listener) => {
          window.addEventListener("test:rail", (event) => {
            if (event instanceof CustomEvent) listener(event.detail)
          })
          return () => undefined
        },
        select: () => undefined,
        retry: () => undefined,
        remove: () => undefined,
        menu: () => undefined,
        place: () => undefined,
      }
    },
    [start("starting"), rail("asleep")] as const,
  )
  await page.goto(framed ? "/rail.html" : "/")
  const view = framed ? await framedView(page) : page.mainFrame()

  return {
    view,
    asked,
    wrote,
    stand: async (next) => {
      await view.evaluate((detail) => {
        window.dispatchEvent(new CustomEvent("test:start", { detail }))
      }, start(next))
      if (framed) await pushRail(page, ENGINE[next])
    },
    answer: (what) => {
      if (what === "list") list.resolve()
      else trak.resolve()
    },
  }
}

/** What the two widths draw differently. Each is found afresh, since the start redraws it. */
export interface Layout {
  /** The bar that says the project is starting while the list is on screen. */
  readonly bar: (started: Started) => Locator
  /** The one that says so while a trak is open. */
  readonly over: (started: Started) => Locator
  readonly openSearch: (started: Started) => Promise<void>
  /** Leave the opened trak. */
  readonly leave: string
}

const scrolled = (view: Frame): Promise<number> => view.evaluate(() => window.scrollY)

/** The word is in `bar` and nowhere else, on the page or in its frame. */
const says = async (page: Page, view: Frame, bar: Locator, word: string): Promise<void> => {
  await expect(bar.getByRole("status").filter({ hasText: word })).toBeVisible()
  const everywhere = view === page.mainFrame() ? [page.mainFrame()] : [page.mainFrame(), view]
  const counts = everywhere.map((frame) =>
    frame.getByRole("status").filter({ hasText: word }).count(),
  )
  expect((await Promise.all(counts)).reduce((sum, count) => sum + count, 0)).toBe(1)
}

/**
 * The whole path, from handed lists to the live page: read, search and open while the engine
 * starts, fail, start again, and then each answer released on its own.
 */
export const runStart = async (page: Page, framed: boolean, layout: Layout): Promise<void> => {
  const started = await openStarting(page, framed)
  const { view, asked, wrote } = started
  const row = view.getByRole("link", { name: REMEMBERED, exact: true })
  const door = view.getByRole("link", { name: "New Trak", exact: true })
  const drawer = view.getByRole("complementary", { name: "Trak" })
  const send = drawer.getByRole("button", { name: "Send answers" })
  await view.evaluate(() => {
    window.testMark = "the first document"
  })

  // The handed rows, the word, and nothing that acts.
  await expect(row).toBeVisible()
  await says(page, view, layout.bar(started), "Starting…")
  await expect(door).toBeDisabled()

  // Search finds a handed title and says what it cannot search.
  await layout.openSearch(started)
  const field = view.getByPlaceholder("Search traks")
  await field.fill("old layout")
  await expect(view.getByText(`can be searched once ${NAME} is ready`)).toBeVisible()
  await field.press("Escape")
  await expect(field).toHaveCount(0)

  // A trak opens over the list. Scrolled only now, since opening one takes the list to its top.
  await row.click()
  await expect(drawer.getByRole("heading", { name: REMEMBERED })).toBeVisible()
  await expect(send).toBeDisabled()
  await says(page, view, layout.over(started), "Starting…")
  await view.evaluate(() => window.scrollTo(0, 40))

  // The start fails under the opened trak, and then goes on.
  await started.stand("failed")
  const alert = drawer.getByRole("alert")
  await expect(alert).toContainText(`${NAME} did not start`)
  await says(page, view, layout.over(started), "Did not start")
  await alert.getByRole("button", { name: "Output" }).click()
  await expect(alert).toContainText("Error: the port is taken")
  await started.stand("starting")
  await expect(alert).toHaveCount(0)
  await says(page, view, layout.over(started), "Starting…")
  expect(asked).toEqual([])

  // Ready: everything is asked, and what was drawn stands until each answer comes.
  await started.stand("ready")
  await expect.poll(() => asked).toContain("/api/traks")
  await expect.poll(() => asked).toContain(`/api/traks/${GATED_ID}`)
  await expect(layout.over(started).getByText("Starting…")).toHaveCount(0)
  await expect(drawer.getByRole("heading", { name: REMEMBERED })).toBeVisible()
  await expect(send).toBeDisabled()

  // The trak's own answer fills its drawer, and turns on nothing on the list.
  started.answer("trak")
  await expect(drawer.getByRole("heading", { name: LIVE })).toBeVisible()
  await expect(send).toBeEnabled()
  await expect(door).toBeDisabled()
  expect(await scrolled(view)).toBe(40)

  // The list's answer replaces the handed rows, and a row whose state changed moves section.
  started.answer("list")
  await drawer.getByRole("link", { name: layout.leave }).click()
  await expect(drawer).toHaveCount(0)
  await expect(view.getByRole("link", { name: LIVE, exact: true })).toBeVisible()
  await expect(row).toHaveCount(0)
  await expect(door).toBeEnabled()
  const needsYou = view.getByRole("list", { name: "Needs you" })
  await expect(needsYou.getByRole("listitem")).toHaveCount(MANY.length - 1)
  await expect(needsYou.getByText(MOVED)).toHaveCount(0)

  expect(await view.evaluate(() => window.testMark)).toBe("the first document")
  expect(wrote).toEqual([])
}
