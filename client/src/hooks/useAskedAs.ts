/**
 * A query's options, with each answer recorded as asked for the person signed in when its
 * request was sent — `askedAs.ts`. For the answers that differ by who asks and that the
 * remembered trak list saves: every hook that reads such a key takes its options through
 * here, because the cache asks with whichever options it was given last.
 *
 * Called before `useQuery` in the same hook, so the person is named before its first request.
 */

import { useEffect } from "react"
import { askedAs, namePerson, shareAsked } from "../askedAs"
import { useSignedInPerson } from "../slots"

export const useAskedAs = <A extends object, O extends object>(
  options: O & { readonly queryFn: () => Promise<A> },
) => {
  const person = useSignedInPerson()
  useEffect(() => {
    namePerson(person)
  }, [person])
  return { ...options, queryFn: askedAs(options.queryFn), structuralSharing: shareAsked }
}
