/**
 * Saves what the trak list was drawn from, for a host's page to draw while this project's
 * engine starts — `api/trakListCopy.ts`. Only a host names the person signed in, so with no
 * host nothing is saved.
 *
 * **Throttled, not debounced.** A busy turn redraws the list several times a second and
 * storage is synchronous, so the newest drawing is written once a second; a debounce would
 * write nothing until the turn went quiet.
 *
 * **Nothing asked for one person is saved for another, nor from before a clearing.** The
 * list and the goals are the two answers the engine gives differently by who asks. A list
 * asked for somebody else holds the save, and such goals are left out of it — `askedAs.ts`.
 * The forge listing, the pull requests and the file counts depend on the person only through
 * the list they were asked about, so the page hands over those of this list's own traks. The
 * agents, the git status, the usage and the processes are the project's, alike for everybody.
 */

import { useEffect, useRef } from "react"
import { ApiError } from "../../api/http"
import { saveTrakListCopy, sweepTrakListCopies } from "../../api/trakListCopy"
import type { TrakListCopy } from "../../api/trakListCopy"
import { isAskedFor } from "../../askedAs"
import { basePath } from "../../base"
import { useForgetTrakList } from "../../hooks/useForgetTrakList"
import { useSignedInPerson } from "../../slots"

const SAVE_MS = 1000

export const useSaveTrakList = (
  /** When the engine last answered with the list, which is what the copy's age counts from. */
  at: number,
  /** Why the list's last read failed, if it did. */
  error: Error | null,
  /** What the list is drawn from; `undefined` before its first answer. */
  copy: TrakListCopy | undefined,
): void => {
  const person = useSignedInPerson()
  const refused = error instanceof ApiError && error.status === 401
  useForgetTrakList(refused)

  useEffect(() => {
    if (person !== undefined) sweepTrakListCopies(person, Date.now())
  }, [person])

  const latest = useRef({ at, person, refused, copy })
  const timer = useRef<number | undefined>(undefined)
  // No dependencies: the copy is built afresh by every render, and each is what is drawn.
  useEffect(() => {
    latest.current = { at, person, refused, copy }
    if (person === undefined || copy === undefined || refused) return
    timer.current ??= window.setTimeout(() => {
      timer.current = undefined
      const now = latest.current
      if (now.person === undefined || now.copy === undefined || now.refused) return
      if (!isAskedFor(now.copy.list, now.person)) return
      const { goals } = now.copy
      saveTrakListCopy(basePath(document.baseURI), now.person, now.at, {
        ...now.copy,
        goals: goals !== undefined && isAskedFor(goals, now.person) ? goals : undefined,
      })
    }, SAVE_MS)
  })
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      timer.current = undefined
    },
    [],
  )
}
