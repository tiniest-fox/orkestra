/**
 * Tier 1: the list's summary and the trak page's detail stamp one state of a trak alike.
 */

import { describe, expect, it } from "vitest"
import { makeDetail, makeText, makeTrak, makeTrakCreated } from "../fixtures"
import { detailStamp, summaryStamp } from "./checkoutStamp"

const log = [makeTrakCreated({ at: 1_000 })]

describe("the checkout's stamp", () => {
  it("is the same from a summary and a detail of one state, running or at rest", () => {
    const resting = makeDetail({ log })
    const working = makeDetail({
      log,
      transcript: [makeText({ at: 1_500 })],
      custody: { holder: { since: 900 } },
    })

    expect(summaryStamp(makeTrak({ moved: 1_000 }))).toBe(detailStamp(resting))
    expect(summaryStamp(makeTrak({ moved: 1_500, running: true }))).toBe(detailStamp(working))
  })

  it("is later after each line, and later once nothing holds the trak", () => {
    const held = { holder: { since: 900 } }
    const begun = detailStamp(makeDetail({ log, custody: held }))
    const transcript = [makeText({ at: 1_500 }), makeText()]
    const called = detailStamp(makeDetail({ log, transcript, custody: held }))
    const released = detailStamp(makeDetail({ log, transcript }))

    expect(called).toBeGreaterThan(begun)
    expect(released).toBeGreaterThan(called)
  })
})
