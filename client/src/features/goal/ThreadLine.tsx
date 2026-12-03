/**
 * One of the goal's own lines in the thread. What the person said to the composer is
 * their bubble, anchored right as on a trak; everything else is a quiet line with a glyph
 * — a landing in good ink, a failure in bad.
 *
 * **Once the goal's root has been shared, each bubble wears its writer's face** on its
 * top-right corner, with `@login` or *You* — one bubble per writer where two people's
 * messages went in one chat. A goal never shared draws none (`faceOf`).
 */

import { GitMerge, PlayCircle, TriangleAlert } from "lucide-react"
import type { ReactNode } from "react"
import type { SpeakersDto } from "../../api/types"
import Avatar from "../../components/Avatar"
import { faceOf } from "../../format/sharing"
import Line from "../trak-detail/turns/activity/Line"
import Said from "../trak-detail/turns/output/Said"
import type { LineWords } from "./words"

const Face = ({ login, you }: { readonly login: string; readonly you: boolean }): ReactNode => (
  <span className="absolute top-0 right-2 flex items-center gap-1 rounded-pill border border-border bg-surface py-0.5 pr-1.5 pl-0.5 text-2xs text-fg-muted">
    <Avatar who={login} size="sm" />
    {you ? "You" : `@${login}`}
  </span>
)

const INK = { good: "text-tone-good", bad: "text-tone-bad" } as const

const ThreadLine = ({
  words,
  speakers,
  viewer,
}: {
  readonly words: LineWords
  /** Who spoke, once the root was shared — `GoalDetailDto.speakers`. */
  readonly speakers: SpeakersDto | undefined
  /** The viewer's host user id, whose own bubbles say *You*. */
  readonly viewer: string | undefined
}): ReactNode => {
  if (words._tag === "Said")
    return (
      <li className="flex min-w-0 flex-col gap-2 pl-10 max-sm:pl-0">
        {words.voices.map((voice, i) => {
          const face = faceOf(speakers, viewer, voice.writer)
          return (
            <div
              // oxlint-disable-next-line react/no-array-index-key -- a chat's voices are positional
              key={i}
              className={`relative flex min-w-0 justify-end ${face === undefined ? "" : "pt-2.5"}`}
            >
              <Said
                text={voice.text}
                attachments={i === words.voices.length - 1 ? words.attachments : []}
              />
              {face !== undefined && <Face login={face.login} you={face.you} />}
            </div>
          )
        })}
      </li>
    )
  const Glyph = words.tone === "good" ? GitMerge : words.tone === "bad" ? TriangleAlert : PlayCircle
  const ink = words.tone === undefined ? "text-fg-subtle" : INK[words.tone]
  return (
    <li className="min-w-0">
      <Line lead={<Glyph size={12} aria-hidden className={ink} />}>
        <span className={`font-mono text-xs ${words.tone === undefined ? "text-fg-muted" : ink}`}>
          {words.text}
        </span>
      </Line>
    </li>
  )
}

export default ThreadLine
