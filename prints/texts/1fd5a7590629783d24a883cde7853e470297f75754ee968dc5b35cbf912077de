/**
 * How many files each row's checkout has changed and not committed — the count beside the
 * row's context ring, asked as `useUncommittedFiles` asks it.
 *
 * **A fan-out, on purpose, and fenced.** `useForgeListing` says why a request per row was
 * retired there, and the fence here is the answer to the same worry: only a row wearing a
 * ring asks, and it asks again only when its summary moved — `stepFiles.ts` has the rule.
 * So the cost tracks how much the running agents do, not how often the list polls.
 *
 * Held by the page rather than by a row, for the page's reason about the forge: a row can
 * sit under a shut lid, and a query with no observer stops asking.
 */

import { useQueries, useQueryClient } from "@tanstack/react-query"
import type { TrakSummaryDto } from "../../api/types"
import { changedFiles } from "../../format/changedFiles"
import { uncommittedOptions } from "../../hooks/useUncommittedFiles"
import { stepFilesAsks } from "./stepFiles"

export const useStepFiles = (traks: readonly TrakSummaryDto[]): ReadonlyMap<string, number> => {
  const cache = useQueryClient()
  const asks = stepFilesAsks(traks)
  const answers = useQueries({
    queries: asks.map(({ id, stamp }) => uncommittedOptions(cache, id, stamp)),
  })
  return new Map(
    asks.flatMap(({ id }, i): readonly (readonly [string, number])[] => {
      const count = changedFiles(answers[i]?.data)
      return count === undefined ? [] : [[id, count]]
    }),
  )
}
