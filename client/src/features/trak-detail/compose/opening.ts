/**
 * The words a person opened a trak with, which every thread opens with — no other row of
 * it carries them: the composer reads them from the trak's birth, not from a chat.
 *
 * A child is born holding a plan, and its words are its parent's composer's, not a
 * person's — `parent` tells it apart, and it has none.
 */

import type { AttachmentDto, EventDto } from "../../../api/types"

/** What the person typed, and the files sent with it. */
export interface OpeningWords {
  readonly text: string
  readonly attachments: readonly AttachmentDto[]
}

export const openingWords = (log: readonly EventDto[]): OpeningWords | undefined => {
  const born = log[0]
  if (born?._tag !== "TrakCreated" || born.parent !== undefined || born.description.trim() === "")
    return undefined
  return { text: born.description, attachments: born.attachments ?? [] }
}
