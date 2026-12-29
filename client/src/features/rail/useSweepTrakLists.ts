/**
 * Keeps the remembered trak lists on a host's origin to the projects on its rail and to the
 * person signed in, each time either changes — `api/trakListCopy.ts`. The shell's rail
 * remembers none.
 *
 * **A project with no `href` cannot be matched to a copy**, so while the rail holds one no
 * copy is deleted for being off the rail: it might be that project's.
 */

import { useEffect } from "react"
import { frameBase } from "../../api/frame"
import { sweepTrakListCopies } from "../../api/trakListCopy"
import type { RailStateDto } from "../../api/types"
import { useSignedInPerson } from "../../slots"

export const useSweepTrakLists = (rail: RailStateDto | undefined): void => {
  const person = useSignedInPerson()
  useEffect(() => {
    if (rail?.host !== true) return
    const hrefs = rail.projects.flatMap(({ href }) => (href === undefined ? [] : [href]))
    const kept = hrefs.length === rail.projects.length ? new Set(hrefs.map(frameBase)) : undefined
    sweepTrakListCopies(person, Date.now(), kept)
  }, [rail, person])
}
