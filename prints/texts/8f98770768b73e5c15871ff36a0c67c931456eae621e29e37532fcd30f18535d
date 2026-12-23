/**
 * What the viewer may do with a trak or goal, and who else is in it — `TrakAccessDto`.
 * Read by the header's faces and Share press, by the chat bar's place and by the gate
 * cards, so the screen draws each level from the engine's answer and never decides one.
 *
 * Polled, since another person's share moves it as much as the viewer's own. A share
 * sweeps every answer — `useShare`.
 */

import { useQuery } from "@tanstack/react-query"
import { goalAccess } from "../api/goals"
import { trakAccess } from "../api/trak"
import type { TrakAccessDto } from "../api/types"
import { POLL_MS, queryKeys } from "../queryCache"

/** A trak or a goal, as the access and share routes name it. */
export type Shareable = { readonly trak: string } | { readonly goal: string }

export const accessQueryOptions = (
  item: Shareable,
  queryFn: () => Promise<TrakAccessDto> = () =>
    "trak" in item ? trakAccess(item.trak) : goalAccess(item.goal),
) => ({
  queryKey:
    "trak" in item ? queryKeys.access("trak", item.trak) : queryKeys.access("goal", item.goal),
  queryFn,
  refetchInterval: POLL_MS,
})

/** The answer, or `undefined` while it is out or could not be read — which draws nothing. */
export const useAccess = (item: Shareable): TrakAccessDto | undefined =>
  useQuery(accessQueryOptions(item)).data
