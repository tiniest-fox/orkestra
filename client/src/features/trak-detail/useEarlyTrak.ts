/**
 * The trak on screen as the handed lists tell it, from the moment it is opened until its own
 * detail answers.
 *
 * **Held rather than read again**, because the live list usually answers before the detail
 * does and drops the handed one: read again, the drawer would fall back to placeholders in
 * between. The detail's first answer drops what is held for good, so nothing handed over is
 * drawn after it.
 */

import { useState } from "react"
import type { Early } from "../../format/early"
import { type DrawerStart, useDrawerStart } from "../../hooks/useDrawerStart"
import { type EarlyPage, useEarlyPage } from "../../hooks/useEarlyPage"
import { type EarlyTrak, earlyTrak } from "./earlyTrak"

interface Held {
  readonly id: string
  readonly spot: string | undefined
  readonly trak: EarlyTrak | undefined
  /** Whether this trak was ever drawn from the lists, which its controls fade on from. */
  readonly opened: boolean
}

/** With it, what the drawer says of the project's start. */
export interface OpenedEarly extends DrawerStart {
  readonly trak: EarlyTrak | undefined
  /** How the trak's controls stand; `undefined` for one opened on a live page. */
  readonly early: Early | undefined
  /** The page drawn before its engine answers; `undefined` for an ordinary one. */
  readonly page: EarlyPage | undefined
}

export const useEarlyTrak = (
  id: string,
  spot: string | undefined,
  /** Whether the trak's own detail has answered. */
  answered: boolean,
): OpenedEarly => {
  const page = useEarlyPage()
  const start = useDrawerStart()
  const handed = page?.handed
  const open = (): Held => {
    const trak = answered || handed === undefined ? undefined : earlyTrak(handed, id, spot)
    return { id, spot, trak, opened: trak !== undefined }
  }
  const [held, setHeld] = useState(open)
  if (held.id !== id || (!answered && held.spot !== spot)) setHeld(open())
  else if (answered && held.trak !== undefined) setHeld({ ...held, trak: undefined })
  return {
    ...start,
    page,
    trak: held.trak,
    early: held.opened ? (answered ? "live" : "waiting") : undefined,
  }
}
