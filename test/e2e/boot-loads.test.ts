// How many times a boot reads `.orkestra/`. No behavior shows a second read, so the loader is
// counted by wrapping it in place — for this file alone.

import { Effect } from "effect"
import { afterEach, expect, it, vi } from "vitest"
import { bootProject, engines, withCache } from "../support/booted-engine.js"

const loads = vi.hoisted(() => ({ count: 0 }))
vi.mock(import("../../src/library/adapters/library-fs.js"), async (original) => {
  const real = await original()
  return {
    ...real,
    // Counted as it runs: a reload's effect is made at boot and run only when asked for.
    loadLibrary: (...args) =>
      Effect.suspend(() => {
        loads.count += 1
        return real.loadLibrary(...args)
      }),
  }
})

const { boot, stopAll } = engines()
afterEach(stopAll)

it.each([true, false])("a boot loads the library once (cache checkout: %s)", async (cached) => {
  const p = cached ? withCache(bootProject()) : bootProject()
  loads.count = 0
  await boot(p, { cached })
  expect(loads.count).toBe(1)
})
