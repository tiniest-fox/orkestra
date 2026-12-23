/**
 * The goal as the viewer's level leaves it. Every card and bar on the screen draws a press
 * from `GoalDto.offers`, so narrowing the list here is what takes a press off the screen in
 * one place — matching the engine's level gate, where a chat needs `ask` and every other
 * press `drive`. A watcher keeps none; an ask holder keeps Chat.
 *
 * The rest of what a level withholds — the `⋯`'s Pause and Drop, the pause band's Resume,
 * the settings, the composer's stop — is not an offer, so it reads `drives`.
 */

import type { AccessLevelDto, GoalDetailDto, TrakAccessDto } from "../../api/types"
import { driversOf, mayChat, mayDrive, named, ownerOf } from "../../format/sharing"

const offersAt = (
  offers: GoalDetailDto["goal"]["offers"],
  level: AccessLevelDto | undefined,
): GoalDetailDto["goal"]["offers"] => {
  switch (level) {
    case undefined:
    case "owner":
    case "drive":
      return offers
    case "ask":
      return offers.filter((o) => o === "Chat")
    case "watch":
      return []
  }
}

export const levelView = (
  detail: GoalDetailDto,
  level: AccessLevelDto | undefined,
): GoalDetailDto => ({
  ...detail,
  goal: { ...detail.goal, offers: offersAt(detail.goal.offers, level) },
})

/** What the screen draws in place of what the viewer's level withholds. */
export interface GoalLevel {
  /** Pause, Resume, Drop, the settings and the stop are theirs — `drive` and up. */
  readonly drives: boolean
  /** A watcher's band in the chat bar's place, naming the owner where the answer does. */
  readonly watching: { readonly owner: string | undefined } | undefined
  /** Who approves in the viewer's stead, as a line says them; `undefined` for a driver. */
  readonly drivers: string | undefined
}

/** An unanswered access withholds nothing: the engine refuses what it must. */
export const goalLevel = (access: TrakAccessDto | undefined): GoalLevel => {
  const drives = mayDrive(access?.level)
  return {
    drives,
    watching:
      access === undefined || mayChat(access.level) ? undefined : { owner: ownerOf(access)?.login },
    drivers: access === undefined || drives ? undefined : named(driversOf(access)),
  }
}
