import { expect, test } from "@playwright/test"
import { framedView, NAME, openStarting, pushRail, REMEMBERED, runStart } from "./start"
import type { Layout } from "./start"

/**
 * A project's page drawn before its engine answers, at a desk's width: the whole path from the
 * host's lists to the live page, alone and in the rail page's frame. `start.ts` stands in for
 * the host. Nothing here presses anything that spends.
 */

const DESK: Layout = {
  bar: ({ view }) => view.getByRole("banner"),
  over: ({ view }) => view.getByRole("complementary", { name: "Trak" }),
  openSearch: async ({ view }) => {
    // The keys go to the document with the focus, which in a frame is not the page's.
    await view.evaluate(() => window.focus())
    await view.page().keyboard.press("ControlOrMeta+k")
  },
  leave: "Close",
}

test("the handed lists become the live page", async ({ page }) => {
  await runStart(page, false, DESK)
})

test("the handed lists become the live page in the rail's frame", async ({ page }) => {
  await runStart(page, true, DESK)
})

test("a live frame whose engine stops gives way to a new early one", async ({ page }) => {
  const started = await openStarting(page, true)
  await started.stand("ready")
  started.answer("list")
  await expect(started.view.getByRole("link", { name: "New Trak", exact: true })).toBeEnabled()

  await pushRail(page, "asleep")
  await expect.poll(() => started.view.isDetached()).toBe(true)
  await expect(page.locator(`iframe[title="${NAME}"]`)).toHaveCount(1)
  const next = await framedView(page)
  await expect(next.getByRole("link", { name: REMEMBERED, exact: true })).toBeVisible()
  await expect(next.getByRole("status").filter({ hasText: "Starting…" })).toBeVisible()
})
