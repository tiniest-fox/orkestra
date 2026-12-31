import { test } from "@playwright/test"
import { runStart } from "./start"
import type { Layout } from "./start"

/**
 * A project's page drawn before its engine answers, at a phone's width: the whole path from the
 * host's lists to the live page, under the app's own header and under the rail page's.
 * `start.ts` stands in for the host. Nothing here presses anything that spends.
 */

const ALONE: Layout = {
  bar: ({ view }) => view.locator("header").first(),
  over: ({ view }) => view.locator("header").first(),
  openSearch: ({ view }) => view.getByRole("button", { name: "Search traks and files" }).click(),
  leave: "Back",
}

/** Under a host the header is the rail page's, which stays over an opened trak. */
const FRAMED: Layout = {
  bar: ({ view }) => view.page().locator('header[aria-label="Projects"]'),
  over: ({ view }) => view.page().locator('header[aria-label="Projects"]'),
  openSearch: ({ view }) =>
    view.page().getByRole("button", { name: "Search traks and files" }).click(),
  leave: "Back",
}

test("the handed lists become the live page", async ({ page }) => {
  await runStart(page, false, ALONE)
})

test("the handed lists become the live page under the rail's header", async ({ page }) => {
  await runStart(page, true, FRAMED)
})
