/**
 * The remembered trak list to draw while a project's engine starts — `api/trakListCopy.ts`.
 * Read once per project and person, and again only when it may no longer be drawn: it was
 * cleared, or it reached a day old under somebody watching it.
 */

import { useEffect, useState } from "react"
import { readTrakListCopy, watchTrakListCopy } from "../../api/trakListCopy"
import type { TrakListCopy } from "../../api/trakListCopy"

interface Read {
  readonly base: string | undefined
  readonly person: string | undefined
  readonly copy: TrakListCopy | undefined
}

const read = (base: string | undefined, person: string | undefined): Read => ({
  base,
  person,
  copy: base === undefined ? undefined : readTrakListCopy(base, person, Date.now()),
})

export const useTrakListCopy = (
  /** The project's prefix, as `frameBase` gives it; `undefined` where no copy may be drawn. */
  base: string | undefined,
  person: string | undefined,
): TrakListCopy | undefined => {
  const [held, setHeld] = useState(() => read(base, person))
  // During render, so another person's list is never painted for a frame.
  const now = held.base === base && held.person === person ? held : read(base, person)
  if (now !== held) setHeld(now)
  const { copy } = now
  useEffect(() => {
    if (base === undefined || copy === undefined) return undefined
    return watchTrakListCopy(base, () => setHeld(read(base, person)))
  }, [base, person, copy])
  return copy
}
