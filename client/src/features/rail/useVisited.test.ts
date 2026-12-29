/**
 * Tier 2: where a project's frame mounts, kept for as long as the frame is — a frame whose
 * address changed after it mounted would load again.
 */

import { describe, expect, it } from "vitest"
import { renderHook } from "@testing-library/react"
import type { RailProjectDto } from "../../api/types"
import { useVisited } from "./useVisited"

const PROJECTS: readonly RailProjectDto[] = ["/a", "/b", "/c"].map((path) => ({
  path,
  name: path,
  short: path,
  engine: "started",
  href: `/p${path}/`,
}))

interface Shown {
  readonly path?: string
  readonly trak?: string
  readonly goal?: string
}

const visits = (first: Shown) =>
  renderHook(({ path, trak, goal }: Shown) => useVisited(PROJECTS, path, trak, goal), {
    initialProps: first,
  })

describe("useVisited", () => {
  it("remembers the goal a project was first shown at, whatever is named after it", () => {
    const { result, rerender } = visits({ path: "/a", goal: "g-1" })
    const mounted = [{ path: "/a", trak: undefined, goal: "g-1" }]
    expect(result.current).toEqual(mounted)

    rerender({ path: "/a", goal: "g-2" })
    rerender({ path: "/a", trak: "t-1" })
    rerender({})
    expect(result.current).toEqual(mounted)
  })

  it("keeps each project's own first screen", () => {
    const { result, rerender } = visits({ path: "/a" })
    rerender({ path: "/b", trak: "t-1" })
    rerender({ path: "/c", goal: "g-1" })
    expect(result.current).toEqual([
      { path: "/a", trak: undefined, goal: undefined },
      { path: "/b", trak: "t-1", goal: undefined },
      { path: "/c", trak: undefined, goal: "g-1" },
    ])
  })
})
