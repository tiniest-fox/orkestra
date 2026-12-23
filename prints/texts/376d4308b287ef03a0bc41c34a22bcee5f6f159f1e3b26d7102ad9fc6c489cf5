/**
 * Leave a note for the composer on one plan entry, change it, or take it back — the note
 * that means *when the work gets here, recompose with this*. **Spends nothing and starts
 * no drive**, under `useSetHold`'s contract and for its reasons: it is a press meant to land
 * while an agent works.
 *
 * Which entries take one, and what each holds, are the engine's answers on the detail —
 * `noteable` and `notes` — so this reads them rather than deciding: the field is offered
 * exactly where the route takes it. Both keys, for `useApprove`'s reason.
 *
 * One refusal of its own, `409 NotNoteable`: the screen offered an entry the engine no
 * longer takes, because the composer started or the step went by.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { setNote } from "../../api/actions"
import { RefusedError } from "../../api/http"
import type { TrakDetailDto } from "../../api/types"
import { refusalSaid } from "../../format/refusal"
import { queryKeys } from "../../queryCache"
import { useScopedTo } from "../../hooks/useScopedTo"
import { keyFor } from "./family/rows"

export interface Noting {
  /** The note pending on the entry at `at`, or `undefined` where none is. */
  readonly noteAt: (at: number) => string | undefined
  /** Whether the entry at `at` may carry a note now. */
  readonly offered: (at: number) => boolean
  /** Leave or replace the note at `at`; `undefined` takes it back. Does nothing while pending. */
  readonly save: (at: number, note: string | undefined) => void
  readonly isPending: boolean
  /** Why the last press did not land, in a sentence. `undefined` when none has failed. */
  readonly said: string | undefined
  /** On `manual` a note never fires by itself; the field says where it waits instead. */
  readonly manual: boolean
}

/** Injectable so the decisions here are reachable without React or a network. */
export const noteMutationOptions = (
  id: string,
  cache: {
    readonly invalidateQueries: (filters: {
      readonly queryKey: readonly unknown[]
    }) => Promise<void>
  },
  mutationFn: (args: {
    readonly at: number
    readonly note: string | undefined
  }) => Promise<void> = (args) => setNote(id, args.at, args.note),
) => ({
  mutationFn,
  onSuccess: () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: queryKeys.trak(id) }),
      cache.invalidateQueries({ queryKey: queryKeys.traks }),
    ]),
})

/** The pending notes, by entry — what `Noting.noteAt` reads. */
export const notesOf = (trak: Pick<TrakDetailDto, "notes">): ReadonlyMap<number, string> =>
  new Map((trak.notes ?? []).map((n) => [n.step, n.note]))

/** A note waiting behind Recompose at a gate: the entry's key, `2-review`, and the note. */
export interface GateNote {
  readonly at: string
  readonly text: string
}

/**
 * The note on the step whose gate is waiting for a person, or `undefined` where no step
 * gate waits or none was left on it. The engine never fires a note at a waiting gate; it
 * waits there behind Recompose, and Approve, Skip or Recompose spends it.
 */
export const gateNote = (
  trak: Pick<TrakDetailDto, "state" | "notes" | "plan"> | undefined,
): GateNote | undefined => {
  if (trak?.state._tag !== "AwaitingHuman") return undefined
  const { step } = trak.state
  const text = notesOf(trak).get(step)
  const entry = trak.plan?.steps[step]
  return text === undefined || entry === undefined ? undefined : { at: keyFor(entry, step), text }
}

export const useNote = (id: string, trak: TrakDetailDto | undefined): Noting => {
  const cache = useQueryClient()
  const mutation = useMutation(noteMutationOptions(id, cache))
  useScopedTo(id, mutation.reset)
  const error = mutation.error ?? undefined
  const notes = notesOf({ notes: trak?.notes })
  const offered = new Set(trak?.noteable ?? [])
  return {
    noteAt: (at) => notes.get(at),
    offered: (at) => offered.has(at),
    save: (at, note) => {
      if (mutation.isPending) return
      const said = note?.trim()
      mutation.mutate({ at, note: said === "" ? undefined : said })
    },
    isPending: mutation.isPending,
    said:
      error === undefined
        ? undefined
        : error instanceof RefusedError
          ? refusalSaid(error.refusal)
          : "Could not save the note.",
    manual: trak?.mode === "manual",
  }
}
