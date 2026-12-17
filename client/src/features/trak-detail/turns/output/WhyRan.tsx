/**
 * Why a turn ran again, at the point in the sequence where it happened.
 *
 * **Two shapes, because the two are not the same kind of thing**, and neither is a rule
 * across the pane. A separator saying *first attempt* announces something ordinary; what
 * earns a mark is the *second* turn, and what it earns is an answer to *why was there
 * one*.
 *
 * A failed check is something that **happened**, like every other line here, so it is an
 * ordinary `Line` in the same two columns: a warning glyph in the lead, the check's name
 * in red. A check failing is news, not a chapter break.
 *
 * A human's message is the one thing on this surface a person **wrote**, and the only
 * thing addressed *to* the agent rather than reported about it — so it takes the shape
 * everything addressed to an agent takes, anchored right. Being conventional about the
 * one element every reader has already learnt somewhere else costs nothing.
 *
 * **Once the root is shared it says who wrote it**, a face per writer: several people's
 * messages sent as one chat are one bubble each — `Why.parts`.
 */

import type { ReactNode } from "react"
import { PackageCheck, RotateCcw, Shuffle, TriangleAlert } from "lucide-react"
import { cannotRunWords } from "../../../../format/failure"
import { bareName, qualifierOf } from "../../../../format/modelName"
import type { Why } from "../../filed"
import Line from "../activity/Line"
import Said from "./Said"
import { faceFor, type Viewer } from "../../viewer"

type Switched = Extract<Why, { readonly _tag: "Switched" }>

/**
 * A model switch, in the words the notice used while the trak stood at the failure: the
 * cause, then the move. The old name is struck, because it is no longer what the step runs on.
 */
const SwitchedRow = ({ why }: { readonly why: Switched }): ReactNode => (
  <li className="min-w-0">
    <Line lead={<Shuffle size={12} className="text-fg-subtle" />}>
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="shrink-0 font-mono text-xs text-fg">Model changed</span>
        <span className="min-w-0 truncate font-mono text-xs text-fg-subtle">
          {why.cannotRun === undefined
            ? ""
            : `${cannotRunWords(why.cannotRun, qualifierOf(why.from)).cause} — `}
          moved from <s>{bareName(why.from)}</s> to {bareName(why.to)}
        </span>
      </span>
    </Line>
  </li>
)

const WhyRan = ({ why, viewer }: { readonly why: Why; readonly viewer: Viewer }): ReactNode => {
  if (why._tag === "Switched") return <SwitchedRow why={why} />
  if (why._tag === "Said" && why.parts !== undefined)
    return why.parts.map((part, i) => (
      // A chat's parts are fixed once written, so their order is their identity.
      // oxlint-disable-next-line react/no-array-index-key -- a written chat never reorders
      <li key={i} className="flex min-w-0 justify-end pl-10 max-sm:pl-0 @max-[40rem]/pane:pl-0">
        <Said
          text={part.message}
          attachments={i === 0 ? why.attachments : []}
          face={faceFor(viewer, part)}
        />
      </li>
    ))
  if (why._tag === "Said")
    return (
      <li className="flex min-w-0 justify-end pl-10 max-sm:pl-0 @max-[40rem]/pane:pl-0">
        <Said text={why.text} attachments={why.attachments} face={faceFor(viewer, why)} />
      </li>
    )

  return (
    // No air of its own. This row is where one turn ends and the next begins, and `Line`'s
    // 2px alone would leave it flush against the last row of the turn before it and the
    // first row of its own — a boundary marker with nothing either side of it to mark. The
    // list's gap is what separates it, symmetrically and by the same amount as everything
    // else, so a second helping here would make the one row that says *a boundary* the one
    // row spaced unlike its neighbours.
    <li className="min-w-0">
      <Line
        lead={
          why._tag === "CheckFailed" ? (
            <TriangleAlert size={12} className="text-tone-bad" />
          ) : why._tag === "Filing" ? (
            // The bar's own mark for the press, so the row reads as what was pressed.
            <PackageCheck size={12} className="text-fg-subtle" />
          ) : (
            <RotateCcw size={12} className="text-fg-subtle" />
          )
        }
      >
        <span className="flex min-w-0 items-baseline gap-2">
          <span
            className={`shrink-0 font-mono text-xs ${
              why._tag === "CheckFailed" ? "text-tone-bad" : "text-fg"
            }`}
          >
            {why._tag === "CheckFailed"
              ? `${why.name} failed`
              : why._tag === "Filing"
                ? "Asked to file"
                : "Restarted"}
          </span>
          <span className="min-w-0 truncate font-mono text-xs text-fg-subtle">
            {why._tag === "CheckFailed"
              ? "re-entering the agent to fix it"
              : why._tag === "Filing"
                ? "handing over what it has"
                : "the turn was cut off"}
          </span>
        </span>
      </Line>
    </li>
  )
}

export default WhyRan
