/**
 * What the access answer and `speakers` say about a trak or goal, read the one way every
 * surface reads them: whether sharing is drawn at all, what the viewer's level lets them
 * press, who drives, and whose face a message wears.
 *
 * **Nothing about sharing is drawn on an engine that serves one person.** That engine
 * answers nobody in the item and no members, so `sharingDrawn` is `false` there and every
 * face, Share press, band and line below it stays off — with no flag of its own to forget.
 */

import type { LucideIcon } from "lucide-react"
import { Eye, MessageSquare, ShipWheel } from "lucide-react"
import type {
  AccessLevelDto,
  PersonDto,
  SharedPersonDto,
  SpeakersDto,
  TrakAccessDto,
} from "../api/types"

/**
 * Whether the item has anyone to show or anyone to let in: a second person in it, or an
 * owner with members to invite. `false` while the answer is still out, so nothing flickers on.
 */
export const sharingDrawn = (access: TrakAccessDto | undefined): boolean =>
  access !== undefined && (access.people.length > 1 || access.members.length > 0)

/** The viewer may chat with the agent — `ask` and up. An unanswered access withholds nothing. */
export const mayChat = (level: AccessLevelDto | undefined): boolean => level !== "watch"

/**
 * The viewer may approve, answer, stop, merge and every other press but a share — `drive`
 * and up. An unanswered access withholds nothing: the engine refuses what it must.
 */
export const mayDrive = (level: AccessLevelDto | undefined): boolean =>
  level === undefined || level === "owner" || level === "drive"

/** A level somebody other than the owner holds. */
export type SharedLevel = Exclude<AccessLevelDto, "owner">

/** What a shared level is called to the person holding it, its mark, and what it lets them do. */
export interface Role {
  readonly noun: string
  readonly icon: LucideIcon
  readonly allows: string
}

export const roleOf = (level: SharedLevel): Role => {
  switch (level) {
    case "watch":
      return { noun: "Watcher", icon: Eye, allows: "Read the trak." }
    case "ask":
      return { noun: "Can ask", icon: MessageSquare, allows: "Read, and chat with the agent." }
    case "drive":
      return { noun: "Driver", icon: ShipWheel, allows: "Approve, answer, stop and merge." }
  }
}

/** The viewer's level where somebody else owns the item, or `undefined` for the owner. */
export const sharedLevel = (access: TrakAccessDto | undefined): SharedLevel | undefined =>
  access === undefined || access.level === "owner" ? undefined : access.level

/** The item's owner, who is first in `people`. */
export const ownerOf = (access: TrakAccessDto): SharedPersonDto | undefined =>
  access.people.find((p) => p.level === "owner")

/** Everyone who may approve — the owner and every drive holder — owner first. */
export const driversOf = (access: TrakAccessDto): readonly SharedPersonDto[] =>
  access.people.filter((p) => p.level === "owner" || p.level === "drive")

/** `@maya or @jun`, `@maya, @jun or @sam` — the people a line names, as it says them. */
export const named = (people: readonly { readonly login: string }[]): string => {
  const ats = people.map((p) => `@${p.login}`)
  const last = ats.at(-1)
  return ats.length <= 1 ? (last ?? "") : `${ats.slice(0, -1).join(", ")} or ${last ?? ""}`
}

/**
 * The members the search field keeps: a login or a display name holding what was typed,
 * case aside. Everyone for an empty field.
 */
export const matching = (members: readonly PersonDto[], typed: string): readonly PersonDto[] => {
  const q = typed.trim().toLowerCase()
  return q === ""
    ? members
    : members.filter((m) => m.login.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
}

/** Who wrote a message or made a press, by what the log carries about it. */
export interface Writer {
  readonly by?: string | undefined
  readonly composer?: true | undefined
}

/**
 * The face a message or a press wears, or `undefined` where it wears none: the root has
 * never been shared, or a goal's composer wrote it, which no person did. A writer the log
 * does not name is the owner. `you` is the viewer's own, and `login` what the face shows.
 */
export const faceOf = (
  speakers: SpeakersDto | undefined,
  viewer: string | undefined,
  writer: Writer,
): { readonly login: string; readonly you: boolean } | undefined => {
  if (speakers === undefined || writer.composer === true) return undefined
  const user = writer.by ?? speakers.owner
  if (user === undefined) return undefined
  const login = speakers.people.find((p) => p.user === user)?.login ?? user
  return { login, you: viewer !== undefined && user === viewer }
}
