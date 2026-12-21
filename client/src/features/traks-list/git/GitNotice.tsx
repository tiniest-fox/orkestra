/**
 * A problem a press earned, said in full with its way through beside it: the title in the
 * problem's tone, the sentence, the files, the one press that fixes it where there is one,
 * and a dismiss. The strip
 * floats it over the bar's right end; the phone's dock draws it `tap`, as a row above the
 * band.
 *
 * **The fix press is `GitFixPress`**, in the problem's tone.
 *
 * **Set from origin says its outcome here too**: the repair landing, in the good tone with
 * a check, and its failure, with git's text under the sentence on the tone's fill and the
 * press offered again.
 *
 * **A push GitHub refused draws GitHub's lines under the title**, then the fix and git's
 * whole text faded — `GitHubRefusal`. The notice grows taller for it.
 *
 * **No press spends.** The stash press and Set from origin are `git` against the project
 * checkout, and
 * *Resolve in a Trak* opens the New Trak page with the request written — the person
 * starts that trak there.
 */

import type { ReactNode } from "react"
import { Archive, Bot, CircleCheck, Signpost, TriangleAlert, X } from "lucide-react"
import { toneFill, toneInk } from "../../../format/tone"
import BlockedDoor, { MUTED } from "../../../components/BlockedDoor"
import GitHubRefusal from "../../../components/GitHubRefusal"
import type { StartBlock } from "../../../slots"
import GitFixPress, { fixLook } from "./GitFixPress"
import type { GitFix, GitProblem } from "./gitView"

const FIX_GLYPH = { Stash: Archive, Resolve: Bot, SetHead: Signpost } as const

const GitNotice = ({
  problem,
  idle,
  tap,
  fix,
  dismiss,
  resolveOff,
}: {
  readonly problem: GitProblem
  /** Nothing is running, so the fix may be pressed. */
  readonly idle: boolean
  /** The phone's row: presses at the 44px floor. */
  readonly tap: boolean
  readonly fix: (fix: GitFix) => void
  readonly dismiss: () => void
  /**
   * The host's answer where every choice New Trak offers is blocked. *Resolve in a Trak* is
   * then muted and opens the answer rather than a page that would send the person back —
   * and with it the description it carries.
   */
  readonly resolveOff: StartBlock | undefined
}): ReactNode => {
  const way = problem.fix
  const Glyph = way === undefined ? undefined : FIX_GLYPH[way._tag]
  const off = way?._tag === "Resolve" ? resolveOff : undefined
  const Mark = problem.tone === "good" ? CircleCheck : TriangleAlert
  return (
    <div role={problem.tone === "good" ? "status" : "alert"} className="flex flex-col gap-2">
      <div className={`flex items-start gap-2 ${toneInk[problem.tone]}`}>
        <Mark size={13} aria-hidden className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">{problem.title}</div>
          {problem.github === undefined ? (
            <div className="mt-0.5 text-sm break-words text-fg-muted">{problem.body}</div>
          ) : (
            <div className="mt-1">
              <GitHubRefusal words={problem.github} />
            </div>
          )}
        </div>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={dismiss}
          className={`-mt-1 -mr-1 flex shrink-0 items-center justify-center rounded-control text-fg-muted transition-colors hover:bg-hover-bare ${tap ? "size-11" : "size-6"}`}
        >
          <X size={13} aria-hidden />
        </button>
      </div>
      {problem.files.length > 0 && (
        <ul
          className={`max-h-40 space-y-0.5 overflow-y-auto rounded-control px-2 py-1.5 font-mono text-2xs text-fg ${toneFill[problem.tone]}`}
        >
          {problem.files.map((file) => (
            <li key={file} className="truncate">
              {file}
            </li>
          ))}
        </ul>
      )}
      {problem.detail !== undefined && (
        <pre
          className={`max-h-40 overflow-y-auto rounded-control px-2 py-1.5 font-mono text-2xs break-words whitespace-pre-wrap text-fg ${toneFill[problem.tone]}`}
        >
          {problem.detail}
        </pre>
      )}
      {way !== undefined && Glyph !== undefined && off !== undefined && (
        <span className="flex">
          <BlockedDoor block={off} at="above-start">
            {(press) => (
              <button type="button" {...press} className={`${fixLook(problem.tone, tap)} ${MUTED}`}>
                <Glyph size={tap ? 16 : 13} aria-hidden />
                {way.label}
              </button>
            )}
          </BlockedDoor>
        </span>
      )}
      {way !== undefined && Glyph !== undefined && off === undefined && (
        <GitFixPress
          glyph={Glyph}
          label={way.label}
          tone={problem.tone}
          tap={tap}
          disabled={!idle}
          busy={undefined}
          onClick={() => {
            fix(way)
          }}
        />
      )}
    </div>
  )
}

export default GitNotice
