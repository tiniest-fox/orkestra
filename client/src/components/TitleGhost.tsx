/**
 * A drawer's title before it is known: one bar on the title's line. `Skeleton` draws a group
 * at a region's own proportions, and this is one bar inside a header, so it only matches its
 * pulse and its opacity. `label` names the thing for a reader who cannot see the bar.
 */

import type { ReactNode } from "react"

const TitleGhost = ({ label }: { readonly label: string }): ReactNode => (
  <>
    <span className="sr-only">{label}</span>
    <span
      aria-hidden
      className="inline-block h-3.5 w-32 animate-pulse rounded-control bg-surface-2 opacity-60"
    />
  </>
)

export default TitleGhost
