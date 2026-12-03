// Who said what, as a prompt names it. Once a trak's or goal's root has been shared with
// anyone, every message a person sends the agent is rendered with the writer's login in
// front of it, so the agent can tell the people apart; before that, the message is bare and
// the prompt is what it always was.

import { type UserId, type Voice, type Writer, writerOf } from "./trak.js"

/**
 * The people a prompt can name, read for one turn whose root has been shared: the root's
 * owner, who wrote every message that names nobody, and each writer's login as the host
 * answers it. A writer the host could not name is shown by their user id.
 */
export interface Speakers {
  readonly owner: UserId | undefined
  readonly logins: ReadonlyMap<UserId, string>
}

/**
 * The login a prompt names `writer` with, or `undefined` where there is nobody to name: a
 * goal's composer is no person, so its message goes bare.
 */
export const loginOf = (speakers: Speakers, writer: Writer | undefined): string | undefined => {
  if (typeof writer === "object") return undefined
  const user = writer ?? speakers.owner
  return user === undefined ? undefined : (speakers.logins.get(user) ?? user)
}

/**
 * Each part of a message as a message template renders it once the root is shared — the
 * writer's `login`, what they `said`, and a `gap` before every part but the first — or
 * `undefined` where nobody is to be named, which renders the bare message.
 */
export const voicesView = (
  text: string,
  voices: readonly Voice[] | undefined,
  speakers: Speakers | undefined,
):
  | readonly { readonly login: string | undefined; readonly said: string; readonly gap: boolean }[]
  | undefined =>
  speakers === undefined
    ? undefined
    : (voices ?? [{ message: text }]).map((v, i) => ({
        login: loginOf(speakers, writerOf(v)),
        said: v.message,
        gap: i > 0,
      }))
