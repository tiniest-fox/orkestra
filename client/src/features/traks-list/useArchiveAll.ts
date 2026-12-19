/**
 * Archive every trak the *Merged* section holds, one `archiveTrak` after another — the
 * route `useArchive` presses, once per member, and **spends nothing**.
 *
 * **Under `useArchive`'s contract, kept for the whole run**: disabled while any archive
 * is in flight, a callback that refuses while disabled, and nothing fires on its own.
 *
 * **One request at a time rather than all at once.** Each archive removes a worktree and
 * deletes branches in the one repository, and git takes the same locks for both, so a
 * burst of them would earn refusals a person did not cause. In order, the count drawn
 * while it runs is also the count that has landed.
 *
 * **A refusal is reported and the run goes on.** One trak that has fallen behind — `409
 * NotFinished`, or a turn holding it — must not leave the rest of the pile standing; the
 * report names each one with `refusalSaid`'s sentence. A running member is never sent
 * (`archiveAllMembers`) and is reported with the sentence the route would have given.
 *
 * **The list is invalidated however the run ends**, so the section empties of whatever
 * did go even when something did not.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { archiveTrak } from "../../api/actions"
import { RefusedError } from "../../api/http"
import type { TrakSummaryDto } from "../../api/types"
import { refusalSaid } from "../../format/refusal"
import { queryKeys } from "../../queryCache"

export interface Refused {
  readonly id: string
  /** What the row calls it. */
  readonly name: string
  readonly said: string
}

export interface ArchiveRun {
  /** Sent in this order. */
  readonly go: readonly TrakSummaryDto[]
  /** Never sent: a turn holds each. */
  readonly running: readonly TrakSummaryDto[]
}

export interface ArchivingAll {
  /** Archive every member, then `clean` if nothing was refused. Silently does nothing
   *  while disabled. */
  readonly archive: (run: ArchiveRun, clean: () => void) => void
  /** Forget the last run's report, for a confirmation opened afresh. */
  readonly reset: () => void
  readonly isPending: boolean
  readonly disabled: boolean
  /** How many have been answered so far, landed or refused. */
  readonly done: number
  /** How many this run sends. */
  readonly total: number
  /** What did not go, once the run has ended. `undefined` before any run has. */
  readonly refused: readonly Refused[] | undefined
}

const nameOf = (trak: TrakSummaryDto): string => trak.title ?? trak.description

const saidOf = (error: unknown): string =>
  error instanceof RefusedError ? refusalSaid(error.refusal) : "Could not archive that."

/** Injectable so the run's decisions are reachable without React or a network. */
export const archiveAllMutationOptions = (
  cache: {
    readonly invalidateQueries: (filters: {
      readonly queryKey: readonly unknown[]
    }) => Promise<void>
  },
  onAnswered: (done: number) => void,
  archive: (id: string) => Promise<void> = archiveTrak,
) => ({
  mutationFn: async (run: ArchiveRun): Promise<readonly Refused[]> => {
    const refused: Refused[] = run.running.map((trak) => ({
      id: trak.id,
      name: nameOf(trak),
      said: refusalSaid({ _tag: "Driving" }),
    }))
    // A chain rather than `Promise.all`, so each waits on the one before — the header
    // says why. `no-await-in-loop` bans the `for` that would say the same.
    await run.go.reduce(async (before: Promise<void>, trak, index) => {
      await before
      try {
        await archive(trak.id)
      } catch (error) {
        refused.push({ id: trak.id, name: nameOf(trak), said: saidOf(error) })
      }
      onAnswered(index + 1)
    }, Promise.resolve())
    return refused
  },
  onSettled: () => cache.invalidateQueries({ queryKey: queryKeys.traks }),
})

export const useArchiveAll = (): ArchivingAll => {
  const cache = useQueryClient()
  const [done, setDone] = useState(0)
  const mutation = useMutation(archiveAllMutationOptions(cache, setDone))
  const disabled = mutation.isPending

  return {
    archive: (run, clean) => {
      if (disabled) return
      setDone(0)
      mutation.mutate(run, {
        onSuccess: (refused) => {
          if (refused.length === 0) clean()
        },
      })
    },
    reset: () => {
      if (!disabled) mutation.reset()
    },
    isPending: mutation.isPending,
    disabled,
    done,
    total: mutation.variables?.go.length ?? 0,
    refused: mutation.data,
  }
}
