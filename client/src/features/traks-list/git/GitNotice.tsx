/**
 * A problem a press earned, said in full with its way through beside it: the title in the
 * problem's tone, the sentence, the files, the one press that fixes it where there is one,
 * and a dismiss. The strip
 * floats it over the bar's right end; the phone's dock draws it `tap`, as a row above the
 * band.
 *
 * **The fix press is drawn here rather than as a `Button`**, because the round settled it
 * in the problem's tone and no variant carries one. It is a quiet button's plate and edge
 * with the tone's ink.
 *
 * **A push GitHub refused draws GitHub's lines under the title**, then the fix and git's
 * whole text faded — `GitHubRefusal`. The notice grows taller for it.
 *
 * **Neither press spends.** The stash press is `git` against the project checkout, and
 * *Resolve in a Trak* opens the New Trak page with the request written — the person
 * starts that trak there.
 */

import type { ReactNode } from "react"
import { Archive, Bot, TriangleAlert, X } from "lucide-react"
import { toneFill, toneInk } from "../../../format/tone"
import BlockedDoor, { MUTED } from "../../../components/BlockedDoor"
import GitHubRefusal from "../../../components/GitHubRefusal"
import type { StartBlock } from "../../../slots"
import type { GitFix, GitProblem } from "./gitView"

const FIX_GLYPH = { Stash: Archive, Resolve: Bot } as const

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
  const look = `inline-flex shrink-0 items-center gap-1.5 rounded-control border border-border bg-surface font-medium whitespace-nowrap transition-colors ${
    tap ? "h-11 px-4 text-base" : "h-7 px-2.5 text-sm"
  } ${toneInk[problem.tone]}`
  const off = way?._tag === "Resolve" ? resolveOff : undefined
  return (
    <div role="alert" className="flex flex-col gap-2">
      <div className={`flex items-start gap-2 ${toneInk[problem.tone]}`}>
        <TriangleAlert size={13} aria-hidden className="mt-0.5 shrink-0" />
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
      {way !== undefined && Glyph !== undefined && off !== undefined && (
        <span className="flex">
          <BlockedDoor block={off} at="above-start">
            {(press) => (
              <button type="button" {...press} className={`${look} ${MUTED}`}>
                <Glyph size={tap ? 16 : 13} aria-hidden />
                {way.label}
              </button>
            )}
          </BlockedDoor>
        </span>
      )}
      {way !== undefined && Glyph !== undefined && off === undefined && (
        <span className="flex">
          <button
            type="button"
            disabled={!idle}
            onClick={() => {
              fix(way)
            }}
            className={`${look} hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-45`}
          >
            <Glyph size={tap ? 16 : 13} aria-hidden />
            {way.label}
          </button>
        </span>
      )}
    </div>
  )
}

export default GitNotice
