// Who is in a trak or a goal, as the wire names them: the access answer, the people who
// spoke, the band a watcher or an asker is shown, and the faces a list row draws. Shared by
// the trak routes, the goal routes and the share routes, which may not import each other.
//
// The log keeps only host user ids — on a share and on `by`. A login and a display name are
// the host's to know, asked of `People.people` on every read, so a renamed person shows their
// new login everywhere and a person the host no longer lists shows their id.

import { Effect } from "effect"
import type { OwnershipDto, PersonDto, SpeakersDto, TrakAccessDto } from "@orkestra/shared/dto/trak"
import type { GoalEvent } from "../workflow/domain/goal.js"
import type { Event } from "../workflow/domain/event.js"
import { UserId } from "../workflow/domain/trak.js"
import { type Root, rootOfItem } from "./drive.js"
import { pressedBy } from "./guard.js"
import { type Item, levelHere, peopleHere, type Person } from "./people.js"

type Directory = ReadonlyMap<UserId, Person>

const directoryOf = (people: readonly Person[]): Directory =>
  new Map(people.map((p) => [p.user, p]))

/** `user` as the wire names them, by their id where the host does not list them. */
const personDto = (directory: Directory, user: UserId): PersonDto => {
  const known = directory.get(user)
  return known === undefined
    ? { user, login: user, name: user }
    : { user, login: known.login, name: known.name }
}

/** The distinct users among `users`, in order, leaving out nobody. */
const distinct = (users: readonly (UserId | undefined)[]): readonly UserId[] => [
  ...new Set(users.filter((u): u is UserId => u !== undefined)),
]

/** Every user `by` names on a trak's or a goal's log. */
export const writersOn = (log: readonly (Event | GoalEvent)[]): readonly UserId[] =>
  distinct(
    log.map((e) =>
      e._tag === "HumanActed" ||
      e._tag === "MessageWaiting" ||
      e._tag === "GoalActed" ||
      e._tag === "GoalMessageWaiting"
        ? e.by
        : undefined,
    ),
  )

/** Whether `root` is `item` itself — the one place its people are changed. */
export const isOwnRoot = (item: Item, root: Root): boolean =>
  "trak" in item
    ? "trak" in root.item && root.item.trak === item.trak
    : "goal" in root.item && root.item.goal === item.goal

/**
 * What this request's viewer may do to `item` and who else is in it — `TrakAccessDto` — or
 * `undefined` where they do not see it. The org's other members go to the owner alone.
 */
export const accessFor = (item: Item) =>
  Effect.gen(function* () {
    const level = yield* levelHere(item)
    if (level === undefined) return undefined
    const root = yield* rootOfItem(item)
    const listed = yield* peopleHere
    const directory = directoryOf(listed)
    const viewer = yield* pressedBy
    const inRoot = [
      ...(root.owner === undefined ? [] : [{ user: root.owner, level: "owner" as const }]),
      ...[...root.shares].map(([user, shared]) => ({ user, level: shared })),
    ]
    const access: TrakAccessDto = {
      level,
      ...(viewer === undefined ? {} : { user: viewer }),
      ...(isOwnRoot(item, root) ? {} : { root: root.item }),
      people:
        listed.length === 0
          ? []
          : inRoot.map((p) => Object.assign(personDto(directory, p.user), { level: p.level })),
      members:
        level === "owner"
          ? listed
              .filter((p) => p.user !== root.owner && !root.shares.has(p.user))
              .map((p) => personDto(directory, p.user))
          : [],
    }
    return access
  })

/**
 * Who spoke on an item under `root` — `SpeakersDto` — or `undefined` where the root has never
 * been shared. `writers` are the users the item's own log names.
 */
export const speakersFor = (root: Root, writers: readonly UserId[]) =>
  Effect.gen(function* () {
    if (!root.shared) return undefined
    const directory = directoryOf(yield* peopleHere)
    const speakers: SpeakersDto = {
      ...(root.owner === undefined ? {} : { owner: root.owner }),
      people: distinct([root.owner, ...root.shares.keys(), ...writers]).map((u) =>
        personDto(directory, u),
      ),
    }
    return speakers
  })

/**
 * The band this request's viewer is shown in place of the presses they may not make — at
 * `watch` or `ask` — naming the owner; `undefined` at `drive` and `owner`.
 */
export const ownershipFor = (item: Item, owner: UserId | undefined) =>
  Effect.gen(function* () {
    const level = yield* levelHere(item)
    if (level !== "watch" && level !== "ask") return undefined
    if (owner === undefined) return undefined
    const band: OwnershipDto = {
      owner: personDto(directoryOf(yield* peopleHere), owner).login,
    }
    return band
  })

/** The people a list's `sharedWith` rows name, or `undefined` where no row names anyone. */
export const listedPeople = (named: readonly (readonly string[] | undefined)[]) =>
  Effect.gen(function* () {
    const users = distinct(named.flatMap((n) => n ?? []).map((u) => UserId.make(u)))
    if (users.length === 0) return undefined
    const directory = directoryOf(yield* peopleHere)
    return users.map((u) => personDto(directory, u))
  })
