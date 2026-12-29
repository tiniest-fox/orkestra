/**
 * Tier 2: which remembered trak lists a host's rail page deletes as its rail and its person
 * change. The rail arrives over a fake bridge with `host` set, as `RailPage.drawer.test.tsx`
 * has it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { RailBridge, RailProjectDto, RailStateDto } from "@orkestra/shared/rail"
import { readTrakListCopy, saveTrakListCopy } from "../../api/trakListCopy"
import type * as Slots from "../../slots"
import RailPage from "./RailPage"

const slot = vi.hoisted((): { person: string | undefined } => ({ person: undefined }))
vi.mock("../../slots", async (real) => ({
  ...(await real<typeof Slots>()),
  useSignedInPerson: () => slot.person,
}))

const project = (name: string, over: Partial<RailProjectDto> = {}): RailProjectDto => ({
  path: `/srv/${name}`,
  name,
  short: name,
  engine: "starting",
  href: `/p/${name}/`,
  ...over,
})

/** Mounts the page on this rail, and answers a way to push the next one. */
const mount = (first: RailStateDto): ((next: RailStateDto) => void) => {
  const listeners = new Set<(state: unknown) => void>()
  window.orkestraRail = {
    state: () => Promise.resolve(first),
    onState: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    select: () => undefined,
    retry: () => undefined,
    remove: () => undefined,
    menu: () => undefined,
    place: () => undefined,
  } satisfies RailBridge
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RailPage />
    </QueryClientProvider>,
  )
  return (next) => {
    act(() => {
      for (const listener of listeners) listener(next)
    })
  }
}

const save = (name: string, person: string): void => {
  const at = Date.now()
  saveTrakListCopy(
    `/p/${name}/`,
    person,
    { list: at, goals: at },
    {
      list: { traks: [], archived: 1 },
      agents: [],
      pulls: [],
      files: [],
    },
  )
}

const kept = (name: string, person: string): boolean =>
  readTrakListCopy(`/p/${name}/`, person, Date.now()) !== undefined

const onRail = (name: string): Promise<HTMLElement> =>
  waitFor(() => {
    const tile = document.querySelector<HTMLElement>(`[title="${name}"], [aria-label*="${name}"]`)
    if (tile === null) throw new Error(`no ${name} on the rail yet`)
    return tile
  })

beforeEach(() => {
  window.localStorage.clear()
  slot.person = "kit"
})
afterEach(() => {
  cleanup()
  delete window.orkestraRail
})

describe("RailPage, over the remembered trak lists", () => {
  it("deletes a copy once its project leaves the rail, and somebody else's at once", async () => {
    save("a", "kit")
    save("b", "kit")
    save("c", "sam")
    const push = mount({ projects: [project("a"), project("b"), project("c")], host: true })
    await waitFor(() => expect(Object.keys(window.localStorage)).toHaveLength(2))
    expect([kept("a", "kit"), kept("b", "kit")]).toEqual([true, true])
    push({ projects: [project("a")], host: true })
    await waitFor(() => expect(kept("b", "kit")).toBe(false))
    expect(kept("a", "kit")).toBe(true)
  })

  it("deletes none for being off the rail while a project on it has no href", async () => {
    save("a", "kit")
    const push = mount({ projects: [project("b", { href: undefined })], host: true })
    await onRail("b")
    expect(kept("a", "kit")).toBe(true)
    push({ projects: [project("b")], host: true })
    await waitFor(() => expect(kept("a", "kit")).toBe(false))
  })

  it("leaves every copy alone on the shell's rail", async () => {
    save("a", "kit")
    mount({ projects: [project("b", { href: undefined })] })
    await onRail("b")
    expect(kept("a", "kit")).toBe(true)
  })
})
