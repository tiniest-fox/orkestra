/**
 * What the foot of the finished pane draws, and — the point of this file — what it refuses
 * to draw for a state that would not take it.
 *
 * **A pick outlives the state it was made in.** Ticking something at `Finished` and then
 * pressing an ending leaves the list full while the trak moves to a state that takes no more
 * work, so the box has to be gated on the offer rather than on there being something in it.
 * Rendered bare, with the ending cell and the doors as props: which states set them is
 * `controls.test.ts` and `endingCell`'s own, and this is about the band given them.
 *
 * **Where Archive is drawn, and that nothing archives without the confirmation** — the
 * promotion table and the guard are the two halves the design settled, so both are asserted
 * over the set of panes rather than the cell somebody thought of.
 *
 * **And what the box sends**: the body, and the base a picked line names — never an agent,
 * because the box has one reader, the Orchestrator.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import FinishedActs from "./FinishedActs"
import type { AutoMergeOffer } from "./PullMergeAbove"
import type { EndingCell } from "../finished"
import type { Picked } from "../../pull-request/picks/reentryBody"
import type { Archiving } from "../../useArchive"
import type { Merge } from "../merge/useMerge"
import type { PullMerging } from "../merge/useMergePullRequest"
import type { MergeMethodPick } from "../merge/useSetMergeMethod"
import type { PullMerge } from "../../pull-request/pullRequest"
import type { Changes } from "./useReenter"

afterEach(cleanup)

const MERGE: Merge = {
  merge: () => {},
  isPending: false,
  disabled: false,
  said: undefined,
  files: [],
  forget: () => {},
}

const ARCHIVING: Archiving = {
  archive: () => {},
  isPending: false,
  disabled: false,
  said: undefined,
}

const CHANGES: Changes = {
  what: "",
  write: () => {},
  send: () => {},
  isPending: false,
  disabled: false,
  said: undefined,
}

/** One thing already ticked, which is what makes each case below about the gate rather than
 *  about an empty list. */
const PICKED: readonly Picked[] = [
  { key: "check:run:1", label: "verify — failing", said: "it failed", where: [], quote: undefined },
]

/** An open pull request #142 GitHub would take, on a repository that only squashes. */
const PULL: PullMerge = {
  number: 142,
  method: "squash",
  methods: ["squash"],
  verdict: { _tag: "Mergeable" },
}

/** The same, on a repository allowing all three methods. */
const THREE: PullMerge = { ...PULL, methods: ["merge", "squash", "rebase"] }

/** The method menu, recording each method picked. */
const picker = () => {
  const picks: string[] = []
  const methodPick: MergeMethodPick = {
    pick: (method) => {
      picks.push(method)
    },
    picking: undefined,
    said: undefined,
  }
  return { picks, methodPick }
}

const PULL_MERGING: PullMerging = {
  merge: () => {},
  isPending: false,
  disabled: false,
  said: undefined,
}

interface Pane {
  readonly cell: EndingCell
  readonly pull?: PullMerge
  readonly pullMerging?: PullMerging
  readonly methodPick?: MergeMethodPick
  readonly doors?: boolean
  readonly merged?: boolean
  readonly moved?: boolean
  readonly waiting?: boolean
  readonly changes?: Changes
  readonly picked?: readonly Picked[]
  readonly archiving?: Archiving
  readonly onClear?: () => void
  readonly phone?: boolean
  readonly autoMerge?: AutoMergeOffer
}

/** `doors` defaults to a state that takes more work, `moved` to a branch something was
 *  committed to, and `merged` and `waiting` to neither — the pane every case about the box
 *  is drawn on. */
const draw = ({
  cell,
  pull,
  pullMerging = PULL_MERGING,
  methodPick = picker().methodPick,
  doors = true,
  merged = false,
  moved = true,
  waiting = false,
  changes = CHANGES,
  picked = PICKED,
  archiving = ARCHIVING,
  onClear = () => {},
  phone = false,
  autoMerge,
}: Pane): void => {
  render(
    <FinishedActs
      cell={cell}
      doors={doors}
      merged={merged}
      moved={moved}
      waiting={waiting}
      instead="Nothing more to decide here."
      destination="main"
      conflicts={false}
      merge={MERGE}
      pull={pull}
      pullMerging={pullMerging}
      methodPick={methodPick}
      autoMerge={autoMerge}
      refusedAbove={false}
      archiving={archiving}
      changes={changes}
      picked={picked}
      onRemove={() => {}}
      onClear={onClear}
      phone={phone}
    />,
  )
}

describe("the box that receives a pick", () => {
  /** `Merging` and `Closing`: with an ending in flight the merge, the archive and the
   *  re-entry are all off, so the pane says which one is running and draws no control at
   *  all — including for a pick made before the state moved. */
  it("draws nothing but the sentence where the state offers nothing", () => {
    draw({ cell: "none", doors: false })

    expect(screen.getByText("Nothing more to decide here.")).toBeDefined()
    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.queryByRole("textbox")).toBeNull()
  })

  /**
   * The case the guard exists for: something is on offer, so the row is drawn — and more
   * work is not, so the box is not, however full the picked list is. A re-entry would be
   * refused `409 NotAtRest`. A refused merge is this pane.
   */
  it("draws no box where something is offered but more work is not", () => {
    draw({ cell: "merge", doors: false })

    expect(screen.getByRole("button", { name: "Merge into main" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Send to the Orchestrator" })).toBeNull()
    expect(screen.queryByRole("textbox")).toBeNull()
  })

  /** Where more work is offered the box stands open with nothing pressed and nothing ticked:
   *  there is no door, so a person who has something to say types it. */
  it("stands open where more work is offered, with nothing ticked", () => {
    draw({ cell: "merge", picked: [] })

    expect(screen.getByRole("textbox", { name: "What next?" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "More work on it" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Ask about it" })).toBeNull()
  })

  /** A pick lands in the open box, so a tick several folds above shows where it went. */
  it("lists a pick in the box", () => {
    draw({ cell: "merge" })

    expect(screen.getByRole("button", { name: "Remove verify — failing" })).toBeDefined()
  })

  /** The box is always there, so it takes no focus — which on a phone is the difference
   *  between a keyboard rising over the card and not. */
  it("takes no focus", () => {
    draw({ cell: "merge" })
    expect(document.activeElement).not.toBe(screen.getByRole("textbox"))
  })

  /** Send is at the box's own foot, never inserted into the row. */
  it("draws the send inside the box and the ending outside it", () => {
    draw({ cell: "merge", picked: [] })

    const box = screen.getByRole("textbox").closest(".rounded-surface")
    expect(box?.contains(screen.getByRole("button", { name: "Send to the Orchestrator" }))).toBe(
      true,
    )
    expect(box?.contains(screen.getByRole("button", { name: "Merge into main" }))).toBe(false)
  })

  /** The send's refusal is drawn in the band with the box, and only where the box is. */
  it("draws the send's refusal only where the box is", () => {
    draw({ cell: "merge", changes: { ...CHANGES, said: "That trak has already come to rest." } })
    expect(screen.getByRole("alert").textContent).toBe("That trak has already come to rest.")
    cleanup()

    draw({
      cell: "merge",
      doors: false,
      changes: { ...CHANGES, said: "That trak has already come to rest." },
    })
    expect(screen.queryByRole("alert")).toBeNull()
  })

  /** With something ticked the box offers *Clear*, which empties the picked list; with
   *  nothing ticked there is nothing for it to clear, so it is not drawn. */
  it("offers Clear only where something is ticked", () => {
    const cleared: string[] = []
    draw({ cell: "merge", onClear: () => cleared.push("clear") })

    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Clear" }))
    expect(cleared).toEqual(["clear"])
    cleanup()

    draw({ cell: "merge", picked: [] })
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull()
  })
})

/**
 * **What the box sends**: the body composed from the ticks and the sentence, and the base a
 * picked line names. No agent is named — the Orchestrator reads it.
 */
describe("what the box sends", () => {
  const sent: { body: string | undefined; base: string | undefined }[] = []
  const RECORDING: Changes = {
    ...CHANGES,
    what: "why did the review step reject the first attempt?",
    send: (body, base) => sent.push({ body, base }),
  }

  afterEach(() => {
    sent.length = 0
  })

  it("sends what was typed", () => {
    draw({ cell: "merge", changes: RECORDING, picked: [] })
    fireEvent.click(screen.getByRole("button", { name: "Send to the Orchestrator" }))

    expect(sent).toEqual([
      { body: "why did the review step reject the first attempt?", base: undefined },
    ])
  })

  it("sends nothing while the box is blank", () => {
    draw({ cell: "merge", picked: [] })
    expect(screen.getByRole("button", { name: "Send to the Orchestrator" })).toHaveProperty(
      "disabled",
      true,
    )
  })
})

/**
 * **On a phone the box is a sheet behind Ask more**, which shares the band's first line with
 * the ending and counts what is ticked in a chip: inline, the box cost the card the screen.
 */
describe("Ask more on a phone", () => {
  const TWO: readonly Picked[] = [
    { key: "c1", label: "reviewer-a on a.ts", said: "a", where: [], quote: "one" },
    { key: "c2", label: "reviewer-b on b.ts", said: "b", where: [], quote: "two" },
  ]

  it("draws no box, and counts what is ticked on the press", () => {
    draw({ cell: "merge", picked: TWO, phone: true })
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(screen.queryByText("reviewer-a on a.ts")).toBeNull()
    expect(screen.getByRole("button", { name: /^Ask more/ }).textContent).toBe("Ask more2 ticked")
    cleanup()

    draw({ cell: "merge", picked: [], phone: true })
    expect(screen.getByRole("button", { name: /^Ask more/ }).textContent).toBe("Ask more")
  })

  it("shares one pinned line with the ending", () => {
    draw({ cell: "merge", picked: TWO, phone: true })
    const line = screen.getByRole("button", { name: /^Ask more/ }).parentElement?.parentElement
    expect(line?.contains(screen.getByRole("button", { name: "Merge" }))).toBe(true)
    expect(line?.closest(".sticky")).not.toBeNull()
  })

  it("stands alone in the band where the row is empty", () => {
    draw({ cell: "none", picked: [], phone: true })
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Ask more"])
    expect(document.querySelector(".sticky")).not.toBeNull()
  })

  it("opens a sheet holding the named lines, the field and a loud send", () => {
    const removed: string[] = []
    render(
      <FinishedActs
        cell="merge"
        doors
        merged={false}
        moved
        waiting={false}
        instead={undefined}
        destination="main"
        conflicts={false}
        merge={MERGE}
        pull={undefined}
        pullMerging={PULL_MERGING}
        methodPick={picker().methodPick}
        autoMerge={undefined}
        refusedAbove={false}
        archiving={ARCHIVING}
        changes={CHANGES}
        picked={TWO}
        onRemove={(key) => removed.push(key)}
        onClear={() => {}}
        phone
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: /^Ask more/ }))
    const sheet = screen.getByRole("dialog", { name: "What next?" })
    expect(isSheet(sheet)).toBe(true)
    expect(within(sheet).getByRole("textbox", { name: "What next?" })).toBeInTheDocument()
    expect(within(sheet).getByText("reviewer-a on a.ts")).toBeInTheDocument()
    fireEvent.click(within(sheet).getByRole("button", { name: "Remove reviewer-b on b.ts" }))
    expect(removed).toEqual(["c2"])
    const send = within(sheet).getByRole("button", { name: "Send to the Orchestrator" })
    expect(send.className.split(" ")).toContain("bg-accent")

    fireEvent.keyDown(sheet, { key: "Escape" })
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("sends from the sheet, and keeps it open on a refusal", () => {
    const sent: string[] = []
    draw({
      cell: "merge",
      picked: [],
      phone: true,
      changes: {
        ...CHANGES,
        what: "why was the first attempt rejected?",
        said: "That trak has already come to rest.",
        send: (body) => sent.push(body),
      },
    })
    expect(screen.queryByRole("alert")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /^Ask more/ }))
    const sheet = screen.getByRole("dialog", { name: "What next?" })
    expect(within(sheet).getByRole("alert")).toHaveTextContent(
      "That trak has already come to rest.",
    )
    fireEvent.click(within(sheet).getByRole("button", { name: "Send to the Orchestrator" }))
    expect(sent).toEqual(["why was the first attempt rejected?"])
  })

  it("keeps the named lines in the box at desk, with no press", () => {
    draw({ cell: "merge", picked: TWO })
    expect(screen.getByText("reviewer-a on a.ts")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^Ask more/ })).toBeNull()
    expect(screen.getByRole("button", { name: "Merge into main" })).toBeInTheDocument()
  })
})

/**
 * **The row is the ending, and nothing else**, in every cell: the box's Send stands above
 * it, inside the box.
 */
describe("the row", () => {
  const CELLS: readonly { readonly cell: EndingCell; readonly last: string | undefined }[] = [
    { cell: "checking", last: "Checking GitHub…" },
    { cell: "merge", last: "Merge into main" },
    { cell: "archive", last: "Archive" },
    { cell: "menu", last: "" },
    { cell: "none", last: undefined },
  ]

  for (const { cell, last } of CELLS)
    it(`draws the box's send first and the ending last at ${cell}`, () => {
      draw({ cell, picked: [] })
      const names = screen.getAllByRole("button").map((b) => b.textContent)
      expect(names[0]).toBe("Send to the Orchestrator")
      expect(names[1]).toBe(last)
      expect(names.length).toBe(last === undefined ? 1 : 2)
    })

  /** The ghost is a press that is not yet one: in place, and not pressable. */
  it("holds the ending's place with a disabled ghost while GitHub is asked", () => {
    draw({ cell: "checking", picked: [] })
    expect(screen.getByRole("button", { name: "Checking GitHub…" })).toHaveProperty(
      "disabled",
      true,
    )
  })

  it("draws the short labels on a phone", () => {
    draw({ cell: "merge", picked: [], phone: true })
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Ask more", "Merge"])
    cleanup()

    draw({ cell: "checking", picked: [], phone: true })
    expect(screen.getByRole("button", { name: "Checking…" })).toBeDefined()
  })
})

/**
 * **Only the ending is loud**, over every cell. The box's Send never is, so a pane whose
 * ending is the `⋯`, the ghost or nothing has no loud press at all.
 */
describe("which press in the row is the loud one", () => {
  const PRESSES = [
    "Merge into main",
    "Archive",
    "Checking GitHub…",
    "Send to the Orchestrator",
    "More endings",
  ] as const

  /** `primary` is `bg-accent`; `quiet` is `bg-surface`, and its hover names the accent
   *  without ever filling with it — so the whole class name is what decides, never a
   *  substring of one. */
  const loud = (): readonly string[] =>
    PRESSES.filter((name) =>
      (screen.queryByRole("button", { name })?.className.split(" ") ?? []).includes("bg-accent"),
    )

  const CASES: readonly { readonly cell: EndingCell; readonly shouts: readonly string[] }[] = [
    { cell: "checking", shouts: [] },
    { cell: "merge", shouts: ["Merge into main"] },
    { cell: "archive", shouts: ["Archive"] },
    { cell: "menu", shouts: [] },
    { cell: "none", shouts: [] },
  ]

  for (const { cell, shouts } of CASES)
    it(`shouts ${shouts.join("") || "nothing"} at ${cell}`, () => {
      draw({ cell, picked: [] })
      expect(loud()).toEqual(shouts)
    })
})

describe("where Archive is drawn", () => {
  it("draws it loud in the cell where there is nothing left to decide", () => {
    draw({ cell: "archive" })
    expect(screen.getByRole("button", { name: "Archive" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "More endings" })).toBeNull()
  })

  it("keeps it behind the overflow where it is a choice", () => {
    draw({ cell: "menu" })
    expect(screen.getByRole("button", { name: "More endings" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Archive" })).toBeNull()
  })

  it("says the held step never runs", () => {
    draw({ cell: "menu", merged: true, waiting: true })
    fireEvent.click(screen.getByRole("button", { name: "More endings" }))
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive this trak" }))
    expect(screen.getByText(/The merge commit stays\./)).toBeDefined()
    expect(screen.getByText(/The step it is waiting to run never will\./)).toBeDefined()
  })
})

describe("nothing archives without the confirmation", () => {
  const pressed: string[] = []
  const RECORDING: Archiving = { ...ARCHIVING, archive: () => pressed.push("archive") }

  afterEach(() => {
    pressed.length = 0
  })

  /** The promoted press is the trigger, not the act: it opens the panel, sends nothing,
   *  and stays live — the open panel is what says it was taken. */
  it("opens the panel from the promoted press and sends nothing", () => {
    draw({
      cell: "archive",
      merged: true,
      archiving: RECORDING,
    })
    fireEvent.click(screen.getByRole("button", { name: "Archive" }))

    expect(pressed).toEqual([])
    const dialog = screen.getByRole("dialog", { name: "Archive this trak?" })
    expect(within(dialog).getByRole("button", { name: "Archive" })).toBeDefined()
    // The trigger is live, not `disabled` — a disabled crimson press paints its ink at
    // 1.47:1, and the open panel already says which press was taken.
    expect(screen.getAllByRole("button", { name: "Archive" }).length).toBe(2)
  })

  it("archives only on the panel's own press", () => {
    draw({
      cell: "archive",
      merged: true,
      archiving: RECORDING,
    })
    fireEvent.click(screen.getByRole("button", { name: "Archive" }))
    const dialog = screen.getByRole("dialog", { name: "Archive this trak?" })
    fireEvent.click(within(dialog).getByRole("button", { name: "Archive" }))

    expect(pressed).toEqual(["archive"])
  })

  /** The promoted wrapper owns Escape the way `OverflowMenu` does for the other home —
   *  `Confirmation` takes focus and owns no key handler, so this is the container's. */
  it("shuts the promoted panel on Escape, and sends nothing", () => {
    draw({
      cell: "archive",
      merged: true,
      archiving: RECORDING,
    })
    fireEvent.click(screen.getByRole("button", { name: "Archive" }))
    const dialog = screen.getByRole("dialog", { name: "Archive this trak?" })
    fireEvent.keyDown(within(dialog).getByRole("button", { name: "Archive" }), { key: "Escape" })

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(pressed).toEqual([])
  })

  it("confirms from the overflow too, on the same panel", () => {
    draw({ cell: "menu", archiving: RECORDING })
    fireEvent.click(screen.getByRole("button", { name: "More endings" }))
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive this trak" }))

    expect(pressed).toEqual([])
    expect(screen.getByText("Archive this trak?")).toBeDefined()
    fireEvent.click(screen.getByRole("button", { name: "Archive" }))
    expect(pressed).toEqual(["archive"])
  })

  /** The panel's one line changes with what is true of the branch — the merged sentence on
   *  a merged trak, the nothing-was-committed one on a branch that never moved, and the
   *  work-goes one on an unmerged branch with commits. */
  it("says what the press costs, per pane", () => {
    draw({
      cell: "archive",
      merged: true,
      archiving: RECORDING,
    })
    fireEvent.click(screen.getByRole("button", { name: "Archive" }))
    expect(screen.getByText(/The merge commit stays/)).toBeDefined()
    cleanup()

    draw({
      cell: "archive",
      moved: false,
      archiving: RECORDING,
    })
    fireEvent.click(screen.getByRole("button", { name: "Archive" }))
    expect(screen.getByText(/Nothing was ever committed to it/)).toBeDefined()
    cleanup()

    draw({ cell: "menu", archiving: RECORDING })
    fireEvent.click(screen.getByRole("button", { name: "More endings" }))
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive this trak" }))
    expect(screen.getByText(/Nothing on that branch is kept/)).toBeDefined()
  })
})

/**
 * **The forge merge**: GitHub's words for the repository's method, the `⋯` beside it, a
 * panel before anything is sent, and GitHub's refusal above the row.
 */
describe("the pull request's merge", () => {
  it("names the method in GitHub's words, loud, with Archive in the overflow beside it", () => {
    draw({ cell: "mergePull", pull: PULL, picked: [] })
    const names = screen.getAllByRole("button").map((b) => b.textContent)
    expect(names.slice(1)).toEqual(["Squash and merge", ""])
    expect(screen.getByRole("button", { name: "More endings" })).toBeDefined()
    expect(screen.getByRole("button", { name: "Squash and merge" }).className.split(" ")).toContain(
      "bg-accent",
    )
  })

  /** With no auto-merge to offer there is no second line, so the `⋯` joins the first. */
  it("shares one line with Ask more on a phone, the verb alone, the caret and the ⋯ beside", () => {
    draw({ cell: "mergePull", pull: { ...THREE, method: "rebase" }, picked: [], phone: true })
    const order = [...document.querySelectorAll("button")].map(
      (b) => b.getAttribute("aria-label") ?? b.textContent,
    )
    expect(order).toEqual(["Ask more", "Merge", "Merge method", "More endings"])
    const line = screen.getByRole("button", { name: "Ask more" }).parentElement?.parentElement
    expect(line?.contains(screen.getByRole("button", { name: "More endings" }))).toBe(true)
  })
})

describe("GitHub's verdict and the method menu", () => {
  it("draws the press disabled where GitHub blocks it, with GitHub's reason above the row", () => {
    draw({
      cell: "mergePull",
      pull: {
        ...THREE,
        verdict: {
          _tag: "Blocked",
          holds: [{ cause: "reviewRequired" }, { cause: "checks", names: ["verify"] }],
        },
      },
      picked: [],
    })
    expect(screen.getByRole("button", { name: "Squash and merge" })).toHaveProperty(
      "disabled",
      true,
    )
    expect(screen.getByText(/Required status check “verify” is failing\./).textContent).toBe(
      "Merging is blocked. At least 1 approving review is required by reviewers with write access. Required status check “verify” is failing.",
    )
    // The method can still change while the merge is blocked.
    expect(screen.getByRole("button", { name: "Merge method" })).toHaveProperty("disabled", false)
  })

  it("names a conflict as its own sentence, with no headline", () => {
    draw({
      cell: "mergePull",
      pull: { ...PULL, verdict: { _tag: "Blocked", holds: [{ cause: "conflicting" }] } },
      picked: [],
    })
    expect(screen.getByText("This branch has conflicts that must be resolved.")).toBeDefined()
    expect(screen.queryByText(/Merging is blocked/)).toBeNull()
  })

  it("holds the ghost while GitHub has not worked out whether it merges", () => {
    draw({ cell: "mergePull", pull: { ...THREE, verdict: { _tag: "Checking" } }, picked: [] })
    expect(screen.getByRole("button", { name: "Checking GitHub…" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Merge method" })).toBeNull()
  })

  it("draws no caret where the repository allows one method", () => {
    draw({ cell: "mergePull", pull: PULL, picked: [] })
    expect(screen.queryByRole("button", { name: "Merge method" })).toBeNull()
  })

  it("lists the allowed methods in GitHub's order, the picked one checked", () => {
    draw({ cell: "mergePull", pull: THREE, picked: [] })
    fireEvent.click(screen.getByRole("button", { name: "Merge method" }))
    const rows = screen.getAllByRole("menuitemradio")
    expect(rows).toHaveLength(3)
    expect(rows.map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true", "false"])
    expect(rows[0]?.textContent).toContain("Create a merge commit")
    expect(rows[2]?.textContent).toContain("Rebase and merge")
  })

  it("records a picked method and merges nothing", () => {
    let merges = 0
    const { picks, methodPick } = picker()
    draw({
      cell: "mergePull",
      pull: THREE,
      pullMerging: {
        ...PULL_MERGING,
        merge: () => {
          merges += 1
        },
      },
      methodPick,
      picked: [],
    })
    fireEvent.click(screen.getByRole("button", { name: "Merge method" }))
    fireEvent.click(screen.getAllByRole("menuitemradio")[2] ?? document.body)
    expect(picks).toEqual(["rebase"])
    expect(merges).toBe(0)
    expect(screen.queryByRole("menu")).toBeNull()
  })

  it("names auto-merge's method on the line above the row", () => {
    const { autoMerge } = offer({ sentBack: 0, limit: 3 })
    draw({ cell: "mergePull", pull: { ...THREE, method: "rebase" }, picked: [], autoMerge })
    expect(
      screen.getByText("Auto-merge will rebase and merge #142 once GitHub allows it."),
    ).toBeDefined()
  })
})

describe("the pull request's merge, confirmed", () => {
  it("asks first, saying what the method does to main, and merges only on the panel's press", () => {
    let merges = 0
    draw({
      cell: "mergePull",
      pull: PULL,
      pullMerging: {
        ...PULL_MERGING,
        merge: () => {
          merges += 1
        },
      },
      picked: [],
    })
    fireEvent.click(screen.getByRole("button", { name: "Squash and merge" }))
    expect(merges).toBe(0)

    const panel = screen.getByRole("dialog", { name: "Squash and merge #142?" })
    expect(panel.textContent).toContain("The branch’s commits go into main as one commit.")
    expect(panel.textContent).toContain("The branch stays on GitHub until you archive the trak.")
    fireEvent.click(within(panel).getByRole("button", { name: "Squash" }))
    expect(merges).toBe(1)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("shuts the panel on Cancel and on Escape, and merges nothing", () => {
    let merges = 0
    const pullMerging = {
      ...PULL_MERGING,
      merge: () => {
        merges += 1
      },
    }
    draw({ cell: "mergePull", pull: PULL, pullMerging, picked: [] })
    fireEvent.click(screen.getByRole("button", { name: "Squash and merge" }))
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("dialog")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Squash and merge" }))
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(merges).toBe(0)
  })

  it("reads Merging… while the forge merges", () => {
    draw({
      cell: "mergePull",
      pull: PULL,
      pullMerging: { ...PULL_MERGING, isPending: true, disabled: true },
      picked: [],
    })
    expect(screen.getByRole("button", { name: "Merging…" })).toHaveProperty("disabled", true)
  })

  it("draws GitHub's refusal above the row, and leaves the press live", () => {
    const said = "The pull request was not merged: gh exited 1: Required status check is expected."
    draw({ cell: "mergePull", pull: PULL, pullMerging: { ...PULL_MERGING, said }, picked: [] })
    expect(screen.getByRole("alert").textContent).toBe(said)
    expect(screen.getByRole("button", { name: "Squash and merge" })).toHaveProperty(
      "disabled",
      false,
    )
  })

  it("leads a merge GitHub refused with GitHub's own line, then the fix, then gh's whole text", () => {
    const line =
      "GraphQL: dana-k does not have the correct permissions to execute `MergePullRequest` (mergePullRequest)"
    const why = `gh exited 1: ${line}`
    const github = {
      head: "GitHub refused the merge of #41",
      lines: [line],
      fix: "Get write access to this repository on GitHub, or sign in to GitHub, then merge again.",
      full: why,
    }
    const said = `The pull request was not merged: ${why}.`
    draw({
      cell: "mergePull",
      pull: PULL,
      pullMerging: { ...PULL_MERGING, said, github },
      picked: [],
    })
    const shown = screen.getByRole("alert").textContent
    expect(shown.startsWith(github.head)).toBe(true)
    expect(shown.indexOf(line)).toBeLessThan(shown.indexOf(github.fix))
    expect(shown.lastIndexOf(why)).toBeGreaterThan(shown.indexOf(github.fix))
    expect(screen.getByRole("button", { name: "Show all of it" })).toBeDefined()
  })
})

/** Auto-merge on offer at `value`, recording each position asked for. */
const offer = (value: AutoMergeOffer["value"], said?: string) => {
  const asked: boolean[] = []
  const autoMerge: AutoMergeOffer = {
    value,
    setting: {
      set: (on) => {
        asked.push(on)
      },
      isPending: false,
      disabled: false,
      said,
    },
  }
  return { autoMerge, asked }
}

describe("auto-merge beside the pull request's merge", () => {
  it("stands before the merge press at desk, and asks for the other position", () => {
    const { autoMerge, asked } = offer(undefined)
    draw({ cell: "mergePull", pull: PULL, picked: [], autoMerge })

    const toggle = screen.getByRole("switch", { name: "Auto-merge" })
    expect(toggle.getAttribute("aria-checked")).toBe("false")
    // Every press in document order: the box's send, then the switch, then the merge.
    const order = [...document.querySelectorAll("button")].map((b) => b.textContent)
    expect(order.slice(1, 3)).toEqual(["Auto-merge", "Squash and merge"])
    fireEvent.click(toggle)
    expect(asked).toEqual([true])
  })

  it("reads off while stopped, says why above the row, and is pressed on to start again", () => {
    const { autoMerge, asked } = offer({ sentBack: 3, limit: 3, stopped: { _tag: "Conflict" } })
    draw({ cell: "mergePull", pull: PULL, picked: [], autoMerge })

    expect(
      screen.getByText(/Auto-merge stopped after 3 sends.*Turn it on to try again\./),
    ).toBeDefined()
    fireEvent.click(screen.getByRole("switch", { name: "Auto-merge" }))
    expect(asked).toEqual([true])
  })

  it("draws a refused press's reason above the row", () => {
    const { autoMerge } = offer(undefined, "This trak’s goal does not allow auto-merge.")
    draw({ cell: "mergePull", pull: PULL, picked: [], autoMerge })

    expect(screen.getByRole("alert").textContent).toBe(
      "This trak’s goal does not allow auto-merge.",
    )
  })

  it("is drawn nowhere but beside the pull request's merge", () => {
    draw({ cell: "merge", picked: [], autoMerge: offer(undefined).autoMerge })

    expect(screen.queryByRole("switch")).toBeNull()
  })
})

describe("auto-merge on a phone", () => {
  it("takes a second line under Ask more and Merge, with the ⋯ at its right", () => {
    const autoMerge: AutoMergeOffer = {
      value: { sentBack: 0, limit: 3 },
      setting: { set: () => {}, isPending: false, disabled: false, said: undefined },
    }
    draw({ cell: "mergePull", pull: PULL, picked: [], autoMerge, phone: true })

    const toggle = screen.getByRole("switch", { name: "Auto-merge" })
    expect(toggle.getAttribute("aria-checked")).toBe("true")
    expect(toggle.className.split(" ")).toContain("w-full")
    const order = [...document.querySelectorAll("button")].map(
      (b) => b.getAttribute("aria-label") ?? b.textContent,
    )
    expect(order).toEqual(["Ask more", "Merge", "Auto-merge", "More endings"])
    const second = toggle.parentElement?.parentElement
    expect(second?.contains(screen.getByRole("button", { name: "More endings" }))).toBe(true)
    expect(second?.contains(screen.getByRole("button", { name: "Merge" }))).toBe(false)
  })
})

/** The phone's sheet, told from the panel by its rounded top — no Tailwind is loaded here. */
const isSheet = (dialog: HTMLElement): boolean => dialog.querySelector(".rounded-t-sheet") !== null

/** On a phone every confirmation here is a sheet rising from the foot rather than a panel
 *  over the row; the panel's own rules — nothing sent before its press — hold the same. */
describe("the confirmations on a phone", () => {
  it("asks the pull request's merge in a sheet that shuts on its press, merging once", () => {
    let merges = 0
    draw({
      cell: "mergePull",
      pull: PULL,
      pullMerging: {
        ...PULL_MERGING,
        merge: () => {
          merges += 1
        },
      },
      picked: [],
      phone: true,
    })
    fireEvent.click(screen.getByRole("button", { name: "Merge" }))
    const sheet = screen.getByRole("dialog", { name: "Squash and merge #142?" })
    expect(isSheet(sheet)).toBe(true)
    fireEvent.click(within(sheet).getByRole("button", { name: "Squash" }))
    expect(merges).toBe(1)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("asks the loud Archive in a sheet that stays open on a refusal", () => {
    draw({
      cell: "archive",
      merged: true,
      archiving: { ...ARCHIVING, said: "A process still holds the checkout." },
      picked: [],
      phone: true,
    })
    fireEvent.click(screen.getByRole("button", { name: "Archive" }))
    const sheet = screen.getByRole("dialog", { name: "Archive this trak?" })
    expect(isSheet(sheet)).toBe(true)
    expect(within(sheet).getByRole("alert")).toHaveTextContent(
      "A process still holds the checkout.",
    )
    fireEvent.click(sheet)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("shuts the ⋯ as its Archive asks in a sheet, and archives once on the sheet's press", () => {
    const pressed: string[] = []
    draw({
      cell: "menu",
      archiving: { ...ARCHIVING, archive: () => pressed.push("archive") },
      picked: [],
      phone: true,
    })
    fireEvent.click(screen.getByRole("button", { name: "More endings" }))
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive this trak" }))
    expect(screen.queryByRole("menu")).toBeNull()
    const sheet = screen.getByRole("dialog", { name: "Archive this trak?" })
    expect(isSheet(sheet)).toBe(true)

    fireEvent.click(within(sheet).getByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByRole("menu")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "More endings" }))
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive this trak" }))
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Archive" }))
    expect(pressed).toEqual(["archive"])
  })
})
