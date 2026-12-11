/**
 * The empty trak's starters: the opening of a request, laid into the field for the person to
 * finish. The last opens the `@` picker, which is how a person learns there is one.
 */

import type { ReactNode } from "react"
import Button from "../../components/Button"

const STARTERS: readonly { readonly label: string; readonly text: string }[] = [
  { label: "Ask about the code", text: "How does " },
  { label: "Plan a change", text: "Add " },
  { label: "Fix a bug", text: "Fix " },
  { label: "Start with an agent", text: "@" },
]

const Starters = ({ onStart }: { readonly onStart: (text: string) => void }): ReactNode => (
  <div className="flex flex-wrap justify-center gap-2 px-4 pt-4">
    {STARTERS.map((starter) => (
      <Button
        key={starter.label}
        variant="quiet"
        size="sm"
        onClick={() => {
          onStart(starter.text)
        }}
      >
        {starter.label}
      </Button>
    ))}
  </div>
)

export default Starters
