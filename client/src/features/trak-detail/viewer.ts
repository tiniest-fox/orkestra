/**
 * Who is looking at a trak and what the access answer lets them press, read once by the
 * page and handed down whole — so a hop that forwards it cannot drop one fact of it, and
 * every surface asks the same two questions of the same answer.
 *
 * **An unanswered access withholds nothing**, as `mayDrive` and `mayChat` say: the engine
 * refuses what it must, and a screen that greyed itself out while the answer was in
 * flight would flicker every press on each open.
 */

import type { SpeakersDto, TrakAccessDto } from "../../api/types"
import {
  driversOf,
  faceOf,
  mayChat,
  mayDrive,
  named,
  ownerOf,
  type Writer,
} from "../../format/sharing"

export interface Viewer {
  /** May approve, answer, stop, resume, merge, set the mode and end — `drive` and up. */
  readonly drives: boolean
  /** May chat with the agent — `ask` and up. */
  readonly chats: boolean
  /** The viewer's host user id, which a face reads as *You*. */
  readonly user: string | undefined
  /** The owner's login where the viewer is somebody else — whose answer an ask waits on. */
  readonly owner: string | undefined
  /** Everyone who may approve, as a line names them: `@maya or @jun`. */
  readonly drivers: string
  /** The logins of everyone but the owner who may approve — whom a gate also waits on. */
  readonly alsoDrive: readonly string[]
  /** Who spoke, once the root was shared — `TrakDetailDto.speakers`. `undefined` draws no face. */
  readonly speakers: SpeakersDto | undefined
}

export const viewerOf = (
  access: TrakAccessDto | undefined,
  speakers: SpeakersDto | undefined,
): Viewer => ({
  drives: mayDrive(access?.level),
  chats: mayChat(access?.level),
  user: access?.user,
  owner: access === undefined || access.level === "owner" ? undefined : ownerOf(access)?.login,
  drivers: access === undefined ? "" : named(driversOf(access)),
  alsoDrive:
    access === undefined
      ? []
      : driversOf(access)
          .filter((p) => p.level !== "owner")
          .map((p) => p.login),
  speakers,
})

/** Whose face a message or a press wears: the login shown, and whether it is the viewer's own. */
export type Face = NonNullable<ReturnType<typeof faceOf>>

/** The face a message or a press wears for this viewer, or none — `faceOf`. */
export const faceFor = (viewer: Viewer, writer: Writer): Face | undefined =>
  faceOf(viewer.speakers, viewer.user, writer)
