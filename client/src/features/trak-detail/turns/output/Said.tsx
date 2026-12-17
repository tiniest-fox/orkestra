/**
 * What a person wrote to the agent, as the bubble everything addressed to an agent takes.
 *
 * **Two states of one thing.** Filled is a message the agent has: the one that started a
 * turn, or one it read part-way through. `waiting` is the same message before anybody
 * has read it — the same box in the same place with the fill taken out and an edge put
 * where it was, so the difference a reader sees is the one that is true: it is theirs,
 * and it has not landed.
 *
 * The row it sits in is its caller's: a list item at a turn's head, a bare row inside a
 * turn, a row with a mark beside it while it waits.
 *
 * **What a person writes is markdown too**, drawn as `AgentMessage` draws an agent's — so
 * the bubble is a `div`, since a list, a table or a fence cannot sit in a `p` — except that
 * a single newline stays a line break: what they pasted reads back as they pasted it.
 *
 * **Where the files it was sent with go.** On a trak, whose page says which checkout images come from, each image is a
 * thumbnail in a row just above the bubble; every other file is a line inside it, under
 * the words. A goal has no image route, so there every file is a line.
 *
 * **Once the trak's root has been shared, the bubble says who wrote it**: the sender's
 * login, or *You* for the viewer's own, beside a one-letter face, on its top-right corner —
 * on a goal's thread as on a trak's. On a
 * trak nobody else was ever let into every message is the owner's, and nothing is drawn.
 */

import type { ReactNode } from "react"
import type { AttachmentDto } from "../../../../api/types"
import Avatar from "../../../../components/Avatar"
import Markdown, { useMarkdownImages } from "../../../../components/Markdown"
import { kindOf } from "../../../../format/attachments"
import SentFileLine from "./SentFileLine"
import SentThumbs from "./SentThumbs"
import type { Face } from "../../viewer"

const WIDTH = "min-w-0 max-w-[80%] max-sm:max-w-[90%] @max-[40rem]/pane:max-w-[90%]"

const NONE: readonly AttachmentDto[] = []

const Said = ({
  text,
  waiting = false,
  attachments = NONE,
  face,
}: {
  readonly text: string
  readonly waiting?: boolean
  /** What the message was sent with — the `attachments` of the item it came from. */
  readonly attachments?: readonly AttachmentDto[]
  /** Who wrote it, where the root was shared and a person did — `faceFor`. */
  readonly face?: Face | undefined
}): ReactNode => {
  const resolve = useMarkdownImages()
  const images =
    resolve === undefined ? NONE : attachments.filter((f) => kindOf(f.type) === "image")
  const lines = attachments.filter((f) => !images.includes(f))
  // Under a face the column below takes the width, so the bubble fills it rather than
  // taking 80% of 80%.
  const width = images.length === 0 && face === undefined ? WIDTH : "min-w-0 max-w-full"
  const bubble = (
    <div
      className={`${width} rounded-surface px-4 py-2 ${
        waiting ? "border border-source-human/35 text-fg-muted" : "bg-source-human/10 text-fg"
      }`}
    >
      <Markdown said>{text}</Markdown>
      {lines.length === 0 ? undefined : (
        <ul aria-label="Sent files" className="mt-2 flex min-w-0 flex-col gap-1">
          {lines.map((f) => (
            <SentFileLine key={f.path} file={f} />
          ))}
        </ul>
      )}
    </div>
  )
  if (face === undefined && images.length === 0) return bubble
  return (
    <div className={`flex ${WIDTH} flex-col items-end gap-1.5`}>
      {resolve === undefined || images.length === 0 ? undefined : (
        <SentThumbs images={images} resolve={resolve} />
      )}
      {face === undefined ? (
        bubble
      ) : (
        <div className="relative flex min-w-0 max-w-full flex-col items-end pt-2.5">
          {bubble}
          <span className="absolute top-0 right-2 flex items-center gap-1 rounded-pill border border-border bg-surface py-0.5 pr-1.5 pl-0.5 text-2xs text-fg-muted">
            <Avatar who={face.login} size="sm" monogram />
            {face.you ? "You" : `@${face.login}`}
          </span>
        </div>
      )}
    </div>
  )
}

export default Said
