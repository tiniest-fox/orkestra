/**
 * A live ask for a viewer who may not answer it: each question with its context and its
 * options, laid out as `AnswerForm` lays them, with nothing to press or type into.
 *
 * **An option is plain text here, not a press drawn disabled** — something that looks
 * pressable and is not is a broken control, and this viewer will never be able to press it.
 */

import type { ReactNode } from "react"
import { Fragment } from "react"
import type { QuestionDto } from "../../../../api/types"
import Markdown from "../../../../components/Markdown"
import { plainText } from "../../../../format/markdown"

const ReadOnlyAsk = ({ questions }: { readonly questions: readonly QuestionDto[] }): ReactNode => (
  <ol className="flex min-w-0 flex-col gap-4">
    {questions.map((question, i) => (
      // The index is the identity: the questions are positional, and nothing on the wire
      // gives one an id.
      // oxlint-disable-next-line react/no-array-index-key -- positional by definition
      <li key={i} className="grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)]">
        <span className="mt-0.5 font-mono text-2xs text-fg-subtle">
          {String(i + 1).padStart(2, "0")}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-base font-medium leading-5 text-fg [overflow-wrap:anywhere]">
            {question.question}
          </span>
          {question.context === undefined ? undefined : (
            <div className="min-w-0 text-fg-subtle [overflow-wrap:anywhere]">
              <Markdown>{question.context}</Markdown>
            </div>
          )}
        </div>
        {question.options.map((option, j) => (
          <Fragment key={option.label}>
            <span className="pt-1.5 font-mono text-2xs text-fg-subtle">
              {String.fromCharCode(97 + j)}
            </span>
            <p className="mt-1.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-base text-fg [overflow-wrap:anywhere]">{option.label}</span>
              {option.description === undefined ? undefined : (
                <span className="min-w-0 text-sm text-fg-muted [overflow-wrap:anywhere]">
                  {plainText(option.description)}
                </span>
              )}
            </p>
          </Fragment>
        ))}
      </li>
    ))}
  </ol>
)

export default ReadOnlyAsk
