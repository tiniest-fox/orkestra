/**
 * The words a person opened a trak with, where the thread has nowhere else to show them.
 *
 * A trak started with `@agent` is born holding a one-entry plan and no composer turn, so no
 * row of the thread carries the request; the thread opens with it instead. A child is born
 * holding a plan too, but its words are its parent's composer's, not a person's — `parent`
 * tells the two apart. A trak the orchestrator answered carries the request in its own talk.
 */

import type { AttachmentDto, EventDto } from "../../../api/types"

/** What the person typed, and the files sent with it. */
export interface OpeningWords {
  readonly text: string
  readonly attachments: readonly AttachmentDto[]
}

export const openingWords = (log: readonly EventDto[]): OpeningWords | undefined => {
  const born = log[0]
  if (born?._tag !== "TrakCreated" || born.plan === undefined || born.parent !== undefined)
    return undefined
  return { text: born.description, attachments: born.attachments ?? [] }
}
