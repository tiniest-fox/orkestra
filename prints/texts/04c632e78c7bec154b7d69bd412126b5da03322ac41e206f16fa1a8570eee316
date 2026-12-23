/**
 * The faces a shared root wears on the list: each user id its `sharedWith` names, as the
 * login the list's `people` gives it, or the id where the host named nobody for it — and
 * the owner's face on the square of a row the viewer does not own. A surface that holds no
 * `people` draws no faces at all, nor does a root never shared.
 */

import type { PersonDto, TrakSummaryDto } from "../../api/types"

const loginOf = (user: string, people: readonly PersonDto[]): string =>
  people.find((p) => p.user === user)?.login ?? user

/**
 * The owner is left out: a row the viewer does not own wears the owner's face on its
 * square — `ownerLogin` — and a face drawn twice reads as two people.
 */
export const sharedLogins = (
  sharedWith: readonly string[] | undefined,
  people: readonly PersonDto[] | undefined,
  owner: string | undefined,
): readonly string[] =>
  people === undefined || sharedWith === undefined
    ? []
    : sharedWith.filter((user) => user !== owner).map((user) => loginOf(user, people))

/**
 * The login of a trak's owner, for a row the viewer does not own; `undefined` on a row the
 * viewer owns, on an engine that sends no level, and on a surface with no `people`.
 */
export const ownerLogin = (
  trak: TrakSummaryDto,
  people: readonly PersonDto[] | undefined,
): string | undefined =>
  people === undefined ||
  trak.owner === undefined ||
  trak.level === undefined ||
  trak.level === "owner"
    ? undefined
    : loginOf(trak.owner, people)

/** How many faces a row shows before the rest become `+n`. */
export const facesShown = (phone: boolean): number => (phone ? 2 : 3)
