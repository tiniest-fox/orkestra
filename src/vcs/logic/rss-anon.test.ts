import { describe, expect, it } from "vitest"
import { rssAnonOf } from "./rss-anon.js"

describe("rssAnonOf", () => {
  it("answers RssAnon in bytes", () => {
    const status =
      "Name:\tnode\nVmRSS:\t  131072 kB\nRssAnon:\t   98304 kB\nRssFile:\t   32768 kB\n"
    expect(rssAnonOf(status)).toBe(98_304 * 1024)
  })

  it("answers nothing for a status with no RssAnon", () => {
    expect(rssAnonOf("Name:\tnode\nVmRSS:\t  131072 kB\n")).toBeUndefined()
  })
})
