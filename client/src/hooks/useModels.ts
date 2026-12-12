/**
 * `models.yaml` as the engine loaded it — what a step may run on, and what the orchestrator
 * runs on.
 *
 * **In `hooks/` because two places ask**: the start doors, for the CLI the orchestrator runs
 * on, and the plan gate, where a proposed step's model can be swapped.
 *
 * **No `refetchInterval`, for `useAgents`' reason exactly.** The file is read at boot and
 * on a reload pressed in the project menu, and nothing that happens to a trak changes it;
 * a screen that mounts this after a reload asks again.
 *
 * **A failure here is not a failure of the screen.** Sending nothing about a model runs
 * the default, so a door stays live while this list is out.
 */

import { useQuery } from "@tanstack/react-query"
import type { UseQueryResult } from "@tanstack/react-query"
import { listModels } from "../api/fleet"
import type { ModelsDto } from "../api/types"
import { queryKeys } from "../queryCache"

/** Injectable for `agentsQueryOptions`' reason: the key and the absent interval are then reachable without React. */
export const modelsQueryOptions = (queryFn: () => Promise<ModelsDto> = listModels) => ({
  queryKey: queryKeys.models,
  queryFn,
})

export const useModels = (): UseQueryResult<ModelsDto> => useQuery(modelsQueryOptions())
