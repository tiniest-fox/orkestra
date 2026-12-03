/**
 * Who can answer a gate, for a viewer who may not: in place of the presses a driver would
 * see, under the card they would press on. Naming the drivers is the whole of it — the card
 * above already says what is being asked.
 */

import type { ReactNode } from "react"

const DriverLine = ({ drivers }: { readonly drivers: string }): ReactNode => (
  <p className="px-1 text-sm text-fg-muted">A driver approves this — {drivers}.</p>
)

export default DriverLine
