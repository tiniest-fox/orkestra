/**
 * The faces a shared root wears on the list: each user id its `sharedWith` names, as the
 * login the list's `people` gives it, or the id where the host named nobody for it. A
 * surface that holds no `people` draws no faces at all, nor does a root never shared.
 */

import type { PersonDto } from "../../api/types"

export const sharedLogins = (
  sharedWith: readonly string[] | undefined,
  people: readonly PersonDto[] | undefined,
): readonly string[] =>
  people === undefined || sharedWith === undefined
    ? []
    : sharedWith.map((user) => people.find((p) => p.user === user)?.login ?? user)

/** How many faces a row shows before the rest become `+n`. */
export const facesShown = (phone: boolean): number => (phone ? 2 : 3)
