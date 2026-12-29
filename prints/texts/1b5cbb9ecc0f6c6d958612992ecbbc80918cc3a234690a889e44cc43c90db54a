/**
 * Saves what the trak list was drawn from, for a host's page to draw while this project's
 * engine starts — `api/trakListCopy.ts`. Only a host names the person signed in, so with no
 * host nothing is saved.
 *
 * **Throttled, not debounced.** A busy turn redraws the list several times a second and
 * storage is synchronous, so the newest drawing is written once a second; a debounce would
 * write nothing until the turn went quiet.
 *
 * **Nothing the engine answered for one person is saved for another.** The query cache
 * outlives a change of person in an open page, so after one only a newer answer counts:
 * an older list holds the save, and older goals are left out of it. No other answer in the
 * copy differs by who asks.
 */

import { useEffect, useRef } from "react"
import { ApiError } from "../../api/http"
import { saveTrakListCopy, sweepTrakListCopies } from "../../api/trakListCopy"
import type { AnsweredAt, TrakListCopy } from "../../api/trakListCopy"
import { basePath } from "../../base"
import { useForgetTrakList } from "../../hooks/useForgetTrakList"
import { useSignedInPerson } from "../../slots"

const SAVE_MS = 1000

export const useSaveTrakList = (
  /** When the engine last answered with the list, and with the goals. */
  at: AnsweredAt,
  /** Why the list's last read failed, if it did. */
  error: Error | null,
  /** What the list is drawn from; `undefined` before its first answer. */
  copy: TrakListCopy | undefined,
): void => {
  const person = useSignedInPerson()
  const refused = error instanceof ApiError && error.status === 401
  useForgetTrakList(refused)

  const owner = useRef<{ readonly person: string; readonly since: number } | undefined>(undefined)
  useEffect(() => {
    if (person === undefined) return
    if (owner.current?.person !== person)
      owner.current = { person, since: owner.current === undefined ? 0 : Date.now() }
    sweepTrakListCopies(person, Date.now())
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
      const since = owner.current?.since ?? 0
      if (now.at.list <= since) return
      const goals = now.at.goals <= since ? undefined : now.copy.goals
      saveTrakListCopy(basePath(document.baseURI), now.person, now.at, { ...now.copy, goals })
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
