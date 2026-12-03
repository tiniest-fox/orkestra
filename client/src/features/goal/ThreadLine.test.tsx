/** What a person said to the goal's composer: markdown with its line breaks, and a face once shared. */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import type { SpeakersDto } from "../../api/types"
import ThreadLine from "./ThreadLine"
import type { LineWords } from "./words"

afterEach(cleanup)

const speakers: SpeakersDto = {
  owner: "gh:1",
  people: [
    { user: "gh:1", login: "maya", name: "Maya Okafor" },
    { user: "gh:2", login: "jun", name: "Jun Park" },
  ],
}

const said = (voices: Extract<LineWords, { _tag: "Said" }>["voices"]): LineWords => ({
  _tag: "Said",
  voices,
  attachments: [],
})

describe("ThreadLine", () => {
  it("draws a person's message as markdown, keeping a single line break", () => {
    const { container } = render(
      <ul>
        <ThreadLine
          words={said([{ text: "split it\ninto two\n\n`one` more", writer: {} }])}
          speakers={undefined}
          viewer={undefined}
        />
      </ul>,
    )

    const paragraphs = container.querySelectorAll("p")
    expect(paragraphs[0]?.innerHTML).toBe("split it<br>\ninto two")
    expect(screen.getByText("one").tagName).toBe("CODE")
  })

  it("wears no face on a goal never shared", () => {
    render(
      <ul>
        <ThreadLine
          words={said([{ text: "hi", writer: { by: "gh:2" } }])}
          speakers={undefined}
          viewer="gh:2"
        />
      </ul>,
    )
    expect(screen.queryByRole("img")).toBeNull()
  })

  it("wears each writer's face once shared, the viewer's own as You", () => {
    render(
      <ul>
        <ThreadLine
          words={said([
            { text: "one", writer: {} },
            { text: "two", writer: { by: "gh:2" } },
          ])}
          speakers={speakers}
          viewer="gh:2"
        />
      </ul>,
    )
    expect(screen.getByText("@maya")).toBeInTheDocument()
    expect(screen.getByText("You")).toBeInTheDocument()
    expect(screen.queryByText("@jun")).toBeNull()
  })
})
