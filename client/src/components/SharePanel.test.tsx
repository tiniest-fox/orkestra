/**
 * Tier 2: the share list — the owner's controls on a root, and the read-only list everyone
 * else reads.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { ShareToDto, TrakAccessDto } from "../api/types"
import SharePanel from "./SharePanel"

afterEach(cleanup)

const maya = { user: "gh:1", login: "maya", name: "Maya Okafor" }
const jun = { user: "gh:2", login: "jun", name: "Jun Park" }
const leo = { user: "gh:3", login: "leo", name: "Leo Brandt" }

const owners: TrakAccessDto = {
  level: "owner",
  user: maya.user,
  people: [
    { ...maya, level: "owner" },
    { ...jun, level: "ask" },
  ],
  members: [maya, jun, leo],
}

const draw = (access: TrakAccessDto, editable: boolean) => {
  const shared: { user: string; to: ShareToDto }[] = []
  render(
    <SharePanel
      access={access}
      kind="trak"
      acts={
        editable
          ? {
              share: (r) => shared.push({ user: r.user, to: r.to }),
              isPending: false,
              said: undefined,
            }
          : undefined
      }
      onClose={() => undefined}
    />,
  )
  return shared
}

describe("SharePanel", () => {
  it("marks the owner as paying and gives everyone else a level and a remove", () => {
    const shared = draw(owners, true)
    expect(screen.getByText("Owner · pays")).toBeDefined()
    const level = screen.getByRole("radiogroup", { name: "Jun Park's level" })
    expect(within(level).getByRole("radio", { name: "Ask" }).getAttribute("aria-checked")).toBe(
      "true",
    )
    fireEvent.click(within(level).getByRole("radio", { name: "Drive" }))
    fireEvent.click(screen.getByRole("button", { name: "Remove Jun Park" }))
    expect(shared).toEqual([
      { user: jun.user, to: "drive" },
      { user: jun.user, to: "none" },
    ])
  })

  it("offers only members not already in, and lets one in at a level", () => {
    const shared = draw(owners, true)
    expect(screen.queryByRole("radiogroup", { name: "Maya Okafor's level" })).toBeNull()
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Leo Brandt's level" })).getByRole("radio", {
        name: "Watch",
      }),
    )
    expect(shared).toEqual([{ user: leo.user, to: "watch" }])
  })

  it("narrows the members to what was typed", () => {
    draw({ ...owners, members: [leo, { user: "gh:4", login: "tom", name: "Tom A" }] }, true)
    fireEvent.change(screen.getByRole("searchbox", { name: "Find someone" }), {
      target: { value: "tom" },
    })
    expect(screen.queryByText("Leo Brandt")).toBeNull()
    expect(screen.getByText("Tom A")).toBeDefined()
  })

  it("draws a read-only list, saying only the owner changes it", () => {
    draw({ ...owners, level: "ask", user: jun.user, members: [] }, false)
    expect(screen.queryByRole("radiogroup")).toBeNull()
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull()
    expect(screen.getByText("Only @maya changes who is in.")).toBeDefined()
  })
})
