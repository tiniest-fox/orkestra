/**
 * The warning a child's finished pane draws when its branch has a pull request of its own.
 *
 * **A child lands only in its parent's checkout**, so a pull request on its branch is one
 * opened by mistake, and it goes into the base rather than the parent. The pane offers the
 * merge into the parent whatever this says; the line is here so a person knows the pull
 * request exists and closes it on GitHub, which the engine never does for them. A merged
 * one is still named: its work reached the base, and the parent still needs it.
 *
 * In `waiting` tone with the triangle, as the overridden-checks line beside it: a person
 * owes something, and nothing failed.
 */

import type { ReactNode } from "react"
import { TriangleAlert } from "lucide-react"
import ForgeLink from "../../pull-request/reviews/ForgeLink"
import type { StrayPull as Stray } from "../../pull-request/pullRequest"

const StrayPull = ({ pull }: { readonly pull: Stray }): ReactNode => {
  const into = pull.base === undefined ? "" : ` into ${pull.base}`
  const link = <ForgeLink url={pull.url}>pull request #{pull.number}</ForgeLink>
  return (
    <div role="note" className="flex items-start gap-2 text-sm text-tone-waiting">
      <TriangleAlert size={12} aria-hidden className="mt-0.5 shrink-0" />
      {pull.state === "open" ? (
        <span className="min-w-0">
          This piece has {link} open on GitHub{into}. Its work belongs in its parent: merge it
          there, and close the pull request on GitHub.
        </span>
      ) : (
        <span className="min-w-0">
          This piece’s {link} already merged on GitHub{into}. That does not land it: merge it into
          its parent too.
        </span>
      )}
    </div>
  )
}

export default StrayPull
