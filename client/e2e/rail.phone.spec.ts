import type { Locator, Page } from "@playwright/test"
import { expect, test } from "@playwright/test"
import type { RailProjectDto, RailStateDto } from "@orkestra/shared/rail"
import type { TrakListCopy } from "../src/api/trakListCopy"
import { MANY, sizeOf } from "./phone"

/**
 * A host's rail page at a phone's width while a project's engine starts, measured: the greyed
 * list, the placeholder rows, and the band over both.
 *
 * **The host is a stand-in.** The rail arrives over a fake bridge, and the slot that names the
 * signed-in person is filled by rewriting the module Vite serves, as a host's build redirects
 * it. The project's frame is this checkout's own client at `/`, with its list stubbed.
 * Nothing here presses anything that spends.
 */

/** The phone fixtures' rows, with the first of them at work. */
const traks: TrakListCopy["list"]["traks"] = MANY.map((trak, i) =>
  i === 0
    ? Object.assign({}, trak, { running: true, state: { _tag: "AgentWorking" as const, step: 1 } })
    : trak,
)

const copy: TrakListCopy = {
  list: {
    traks,
    archived: 0,
  },
  goals: { goals: [] },
  agents: [],
  pulls: [],
  files: [],
}

const project = (engine: RailProjectDto["engine"]): RailProjectDto => ({
  path: "/srv/harbor",
  name: "harbor",
  short: "harbor",
  engine,
  href: "/",
})

const rail = (engine: RailProjectDto["engine"]): RailStateDto => ({
  projects: [project(engine)],
  host: true,
  selected: "/srv/harbor",
})

/** Open the rail page on `harbor` starting, with its list remembered or not. */
const open = async (page: Page, remembered: boolean): Promise<void> => {
  await page.route(/\/src\/slots\.tsx/u, async (route) => {
    // The frame asks for this module again, and where the browser has cached it the request is
    // conditional: Vite answers that with a 304, whose empty body leaves nothing to rewrite.
    const { "if-none-match": _, ...headers } = await route.request().allHeaders()
    const response = await route.fetch({ headers })
    const source = await response.text()
    const named = source.replace(
      "useSignedInPerson = () => undefined",
      'useSignedInPerson = () => "kit"',
    )
    expect(named).not.toBe(source)
    await route.fulfill({ response, body: named })
  })
  const stored = JSON.stringify({ person: "kit", at: Date.now(), version: 1, copy })
  await page.addInitScript(
    ([state, kept]) => {
      if (window.parent !== window) return
      if (kept !== undefined) window.localStorage.setItem("orkestra_trak_list", kept)
      // Answered, because only some browsers here would draw the live list's one-time offer.
      window.localStorage.setItem("orkestra_push_dismissed", "1")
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
    [rail("starting"), remembered ? stored : undefined] as const,
  )
  await page.goto("/rail.html")
}

const push = (page: Page, engine: RailProjectDto["engine"]): Promise<void> =>
  page.evaluate((state) => {
    window.dispatchEvent(new CustomEvent("test:rail", { detail: state }))
  }, rail(engine))

const band = (page: Page): Locator =>
  page.getByRole("status").filter({ hasText: "Starting harbor" })

/** A box in whole pixels, and the pane below the phone's header. */
const place = (node: Locator): Promise<{ top: number; left: number; bottom: number }> =>
  node.evaluate((el) => {
    const at = el.getBoundingClientRect()
    return { top: at.top, left: at.left, bottom: at.bottom }
  })

const expectBand = async (page: Page): Promise<void> => {
  await expect(band(page)).toContainText("Waiting for its engine to answer.")
  const header = await place(page.locator("header").first())
  const window = page.viewportSize() ?? { width: 0, height: 0 }
  const at = await place(band(page))
  const size = await sizeOf(band(page))
  const pane = window.height - header.bottom
  expect(Math.abs(at.top - header.bottom - pane * 0.34)).toBeLessThanOrEqual(1)
  expect([at.left, size.width]).toEqual([0, window.width])
  expect(Math.abs(size.height - 163)).toBeLessThanOrEqual(3)
  const overrun = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overrun).toBe(0)
}

test("the greyed list lies still under the band, and asks for nothing", async ({ page }) => {
  const asked: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) asked.push(request.url())
  })
  await open(page, true)
  await expectBand(page)

  const list = page.locator("[inert]").filter({ hasText: "number 1" })
  const look = await list.evaluate((el) => {
    const { filter, opacity } = getComputedStyle(el)
    const inside = (node: Element | null): boolean => node !== null && el.contains(node)
    const running = document
      .getAnimations()
      .filter(({ effect }) => effect instanceof KeyframeEffect && inside(effect.target))
    return { filter, opacity, running: running.length }
  })
  expect(look).toEqual({ filter: "grayscale(1)", opacity: "0.45", running: 0 })

  // The dock sits at the pane's foot, inside the grey, and no bar of the list's own is drawn.
  const dock = page.locator('nav[aria-label="Start a trak"]')
  expect((await place(dock)).bottom).toBe(page.viewportSize()?.height)
  await expect(list.locator("header")).toHaveCount(0)

  // Neither a wheel nor a press moves it or opens anything.
  const row = list.getByText("number 2", { exact: false }).first()
  const before = await place(row)
  const address = page.url()
  await page.mouse.move(180, 200)
  await page.mouse.wheel(0, 600)
  await page.touchscreen.tap(180, before.top + 10)
  expect(await place(row)).toEqual(before)
  expect(page.url()).toBe(address)
  expect(asked).toEqual([])
})

test("the placeholder rows fill the pane and fade, with no bar or dock", async ({ page }) => {
  await open(page, false)
  await expectBand(page)
  const rows = page.locator(".animate-pulse")
  expect((await place(rows)).bottom).toBe(page.viewportSize()?.height)
  expect(await rows.evaluate((el) => getComputedStyle(el).maskImage)).toContain("linear-gradient")
  const covered = await rows.evaluate((el) => el.scrollHeight >= el.clientHeight)
  expect(covered).toBe(true)
  await expect(page.locator('nav[aria-label="Start a trak"]')).toHaveCount(0)
})

test("with reduced motion, the band's line and icon hold still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await open(page, true)
  await expect(band(page)).toBeVisible()
  const running = await band(page).evaluate((el) => el.getAnimations({ subtree: true }).length)
  expect(running).toBe(0)
})

test("the live list takes the greyed one's place once the frame has drawn it", async ({ page }) => {
  const { promise: held, resolve: answer } = Promise.withResolvers<void>()
  await page.route(/\/api\/traks$/u, async (route) => {
    await held
    await route.fulfill({ json: copy.list })
  })
  await page.route(/\/api\/goals$/u, (route) => route.fulfill({ json: { goals: [] } }))
  await open(page, true)
  await expect(band(page)).toBeVisible()
  const greyed = page.locator("[inert]").getByText("number 1", { exact: false }).first()
  const was = await place(greyed)

  await push(page, "started")
  const client = page.frameLocator('iframe[title="harbor"]')
  await expect(client.getByRole("status").first()).toBeAttached()
  await expect(band(page)).toBeVisible()

  answer()
  await expect(band(page)).toHaveCount(0)
  await expect(page.locator("[inert]").filter({ hasText: "number 1" })).toHaveCount(0)
  // The same row in the same place, under the page's header.
  const header = await place(page.locator("header").first())
  const row = client.getByText("number 1", { exact: false }).first()
  await expect(row).toBeVisible()
  const now = await place(row)
  expect(Math.abs(now.top + header.bottom - was.top)).toBeLessThanOrEqual(1)
  await expect(page.getByRole("button", { name: "Search traks and files" })).toBeEnabled()
})
