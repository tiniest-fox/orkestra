import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import EffectsCard from "./EffectsCard"

const DENIED = "remote: Permission to acme/widgets.git denied to dana-k."
const GH_AUTH = "To get started with GitHub CLI, please run:  gh auth login"

afterEach(cleanup)

describe("an effect GitHub refused", () => {
  it("heads it with the script's own sentence, and leads with GitHub's lines over the fix", () => {
    const output = `Could not push trak/x, so nothing was sent.\n\n${DENIED}`
    const { container } = render(
      <EffectsCard
        effects={[
          {
            name: "open-pr",
            output,
            failed: true,
            github: { tool: "git", lines: [DENIED] },
          },
        ]}
        at={undefined}
      />,
    )

    expect(screen.getByText("open-pr — Could not push trak/x, so nothing was sent.")).toBeDefined()
    const shown = container.textContent
    const fix = "Get write access to this repository on GitHub, or sign in to GitHub, then retry."
    expect(shown.indexOf(DENIED)).toBeLessThan(shown.indexOf(fix))
    // The whole output is still there, under the fix, and grows on a press.
    expect(shown.lastIndexOf("Could not push trak/x")).toBeGreaterThan(shown.indexOf(fix))
    fireEvent.click(screen.getByRole("button", { name: "Show all of it" }))
    expect(screen.getByRole("button", { name: "Show less" })).toBeDefined()
  })

  it("says gh is not signed in after gh's own lines, where gh exited 4", () => {
    const { container } = render(
      <EffectsCard
        effects={[
          {
            name: "open-pr",
            output: `Could not open a pull request for trak/x.\n\ngh pr create exited 4:\n${GH_AUTH}`,
            failed: true,
            github: { tool: "gh", exit: 4, lines: [GH_AUTH] },
          },
        ]}
        at={undefined}
      />,
    )

    const shown = container.textContent
    const ours = "gh is not signed in to GitHub. Run gh auth login on the engine’s machine"
    expect(shown).toContain(ours)
    expect(shown.indexOf(GH_AUTH)).toBeLessThan(shown.indexOf(ours))
  })

  it("draws a failure GitHub did not speak in as it always did", () => {
    render(
      <EffectsCard
        effects={[{ name: "deploy", output: "exited 1", failed: true }]}
        at={undefined}
      />,
    )

    expect(screen.getByText("deploy could not do it")).toBeDefined()
    expect(screen.queryByRole("button", { name: "Show all of it" })).toBeNull()
  })
})
