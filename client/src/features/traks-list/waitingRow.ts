/**
 * What a row says about a trak resting on an unmet condition — the words, the tone, the
 * mark, the pile's half of the rule, and what is left of the forge's answer once one of
 * the two has taken the status line.
 *
 * **A wait on the deploy says what the deploy said, and nothing else.** The wire names the
 * wait, and where it is `deployed` the row's words are the script's last answer where
 * there is one — *Not live yet* in `working`, *Failed* in `bad`, *Live* in `good` for the
 * sweep it takes the step to start — and *Not live yet* before the script has run at all.
 * No version, no time and no forge clause: the person chose the word alone, and the trak's
 * own page has the rest. The mark stays the dashed ring, in the answer's tone — nothing has
 * settled here either.
 *
 * **A wait that has stopped asking says so before anything else gets a word.** The daemon
 * drops a stopped wait from its sweep, so nothing will ever start the held step — and the
 * trak's own page goes on running `deploy.sh`, so the deploy the wire carries beside a
 * stopped wait goes *live* once the release lands. Read off the deploy alone the row would
 * say *Live* in green, which is the deploy about to release the step; it says *Gave up* in
 * `bad` instead, as the page's own held card does — and it says it for a project's own
 * script too, which is the same wait in the same state. It is read ahead of the pull
 * request as well: `waitFirst` below gives the row to the forge because resolving the pull
 * request is what lets the wait pass, and a wait that has given up will not pass when it
 * does.
 *
 * **The wait is the second override on a list that permits one, and which of the two
 * leads is decided once, in `waitFirst`.** `pullRung` files a finished trak by what GitHub
 * says about its branch, and it has already done so before the wait is read. The wait
 * beats it — a trak with a step still to run is not done, however its pull request stands
 * — **except where the wait is on the branch going in and the forge says it has not.**
 * `merged` and `deployed` cannot pass until the pull request merges, so a row saying *Not
 * live yet* over *Conflicts* names the wait and hides the thing in its way; there the pull
 * request takes the row, and the wait is the quiet clause after it. Once the forge says
 * merged the wait has the row back, which is the post-merge case this file was written
 * for: a deploy being checked sits under *Waiting on deploy* rather than under *Merged*.
 * A forge that could not be asked, or has not answered, yields nothing: `UNASKED` and
 * `ASKING` make no claim about the branch, and a row must not move on one. A project's own
 * condition script is untouched by any of this — it has nothing to do with the branch.
 *
 * Whichever leads, the other is not lost — the pile may move the row but may not delete
 * what was displaced — so it comes back as `aside`, a quiet clause after the leader's own
 * words. The one exception is the deploy's row while the deploy leads, which by the
 * person's choice carries no forge clause.
 *
 * **The words name no condition and count nothing down.** The wire carries the name, but
 * the settled row says *held on a condition* and leaves which one to the trak's own
 * screen — and the next ask is daemon memory the list never fetches. `working` for
 * `HeldCard`'s reason — nobody owes a waiting trak anything, so it is never amber — and
 * `circleDashed` because nothing has settled here yet, which is the mark's meaning at
 * every scale it is drawn at.
 *
 * **Auto-merge is read after the wait, by `autoMerging`.** A finished root the engine is
 * still merging files under *Waiting* and says `Auto-merge` ahead of the rung's words, in
 * `working`; a wait that leads keeps the row, and an ending or a draft files by its rung.
 *
 * **A merge held for approval on GitHub beats both, by `heldForApproval`.** GitHub will not
 * start the check until a person approves it, so the next move is theirs: the row files
 * under *Needs you* and says so in `neutral`, under the plain still shield a *Checks
 * pending* rung wears — a check waiting on a reviewer is not an alarm, so it never wears
 * the engine's own checks gate. It beats a wait too, since the engine records the hold
 * only where the merge is what the wait is for.
 *
 * **The three readers of the rule are all here or read from here.** `rowWords` and
 * `rowMark` below, and `sections.ts`'s `fileOf`, each ask `waitFirst` and nothing else
 * about who leads — so a row cannot wear the dashed ring under *Has issues*, or say
 * *Conflicts* under *Waiting on deploy*. A stop moves the words alone and neither of the
 * other two: the pile a stopped deploy wait sits under was decided and is not a defect.
 */

import type { DeployDto, TrakStateDto, TrakSummaryDto } from "../../api/types"
import { stoppedWords } from "../../format/failure"
import { runInterrupted } from "../../format/interrupted"
import { phaseWords } from "../../format/preparing"
import { seamWords } from "../../format/seam"
import { trakLabel, type TrakLabel } from "../../format/trakLabel"
import type { Rung } from "./pullRung"
import { stateIcon, type StateIcon } from "./stateIcon"

const WAITING: TrakLabel = { label: "Held on a condition", tone: "working" }

/** The wait will not be asked again, so the step it holds is never going to start by itself. */
const GAVE_UP: TrakLabel = { label: "Gave up", tone: "bad" }

const WAITING_ICON: StateIcon = { icon: "circleDashed", running: false }

/**
 * The plain shield, still, as a *Checks pending* rung wears it — not `shieldAlert`, which is
 * the engine's own checks gate and reads as something gone wrong.
 */
const HELD_ICON: StateIcon = { icon: "shield", running: false }

/** A command was in flight and nothing is carrying it — the detail page's stopped notice. */
const STOPPED: TrakLabel = { label: stoppedWords.chip, tone: "bad" }

/** An `ownersGate` row's words, naming who answers it. */
const waitingOn = (owner: string | undefined): TrakLabel => ({
  label: owner === undefined ? "Waiting on its owner" : `Waiting on @${owner}`,
  tone: "neutral",
})

/**
 * Whether the trak's wait is the deploy's — `deployed` is the engine's own name, and the
 * one wait the list files apart from the moment it starts rather than once the script
 * has answered. Read here and by `sections.ts`, so a row cannot say the deploy's words
 * under *Waiting*.
 */
export const onDeploy = (trak: TrakSummaryDto): boolean => trak.waiting?.name === "deployed"

/**
 * Whether the wait needs the branch to go in — the two conditions the engine answers
 * itself, by name. Both learn the pull request merged before anything else, so a pull
 * request that has not is what either is actually waiting on.
 */
const onBranch = (trak: TrakSummaryDto): boolean =>
  trak.waiting?.name === "merged" || onDeploy(trak)

/**
 * Whether auto-merge is on for this finished root and its pull request may still go in: not
 * stopped, not a child, and neither an ending nor a draft where the forge has answered. No
 * forge answer at all — no `origin`, `UNASKED`, `ASKING` — makes no claim against it.
 */
const mergesItself = (trak: TrakSummaryDto, rung: Rung | undefined): boolean =>
  trak.parent === undefined &&
  trak.state._tag === "Finished" &&
  trak.autoMerge !== undefined &&
  trak.autoMerge.stopped === undefined &&
  (rung?.pull === undefined || (rung.pull.state === "open" && !rung.pull.isDraft))

/**
 * Whether a finished root's auto-merge waits for a person to approve a check on GitHub.
 * **Read off the summary, never the rung**: the forge's coarse answer says only *Checks
 * running*, and the rail counts with no rungs at all.
 */
export const heldForApproval = (trak: TrakSummaryDto, rung: Rung | undefined): boolean =>
  mergesItself(trak, rung) && trak.autoMerge?.held !== undefined

/**
 * Whether the wait leads the row over the forge's answer — the one place the two
 * overrides are ordered. `false` where there is no wait at all, so a caller can read it as
 * *the row is the wait's* without first asking whether there is one.
 *
 * The pull request leads only on a wait on the branch going in, and only where the forge
 * has said the branch is out — `Rung.unmerged` carries why the merged rung, `UNASKED` and
 * `ASKING` all read as *not said*. A merge held for approval leads any wait, with no rung
 * to say so: the engine read the open pull request itself.
 */
export const waitFirst = (trak: TrakSummaryDto, rung: Rung | undefined): boolean =>
  trak.waiting !== undefined &&
  !heldForApproval(trak, rung) &&
  !(onBranch(trak) && rung?.unmerged === true)

/**
 * Whether auto-merge is the next move on this trak — the engine's rather than a person's.
 * A finished root with auto-merge on and not stopped, whose pull request is neither an
 * ending nor a draft: a merged or closed one files by its rung, because the sweep leaves
 * `autoMerge` set on both and leading with it would hold them under *Waiting* forever, and
 * a draft is the sweep's *not yet*, which only a person moves — `mergesItself`. False while
 * a check is held for approval, which only a person moves either: `heldForApproval`.
 *
 * Read by `fileOf` after `waitFirst`, by `rowWords` for the line and its tone, and by
 * `RowSquare` for the disc, so the pile and the words cannot disagree.
 */
export const autoMerging = (trak: TrakSummaryDto, rung: Rung | undefined): boolean =>
  mergesItself(trak, rung) && !heldForApproval(trak, rung)

/** `deploy`, or `deploy +2`: the first held check, and how many are held beside it. */
const heldNames = ([first, ...rest]: readonly [string, ...string[]]): string =>
  rest.length === 0 ? first : `${first} +${String(rest.length)}`

/** `own`'s words joined after `lead`, with nothing dangling where `own` has none. */
const leading = (lead: string, own: TrakLabel, ...after: readonly string[]): string =>
  [lead, ...(own.label === undefined ? [] : [own.label]), ...after].join(" · ")

/**
 * The line auto-merge puts on a finished root, where it has one: `Auto-merge` ahead of the
 * rung's own phrase and the pull request's number, in `working` — the engine owes the next
 * move. One held for approval says so instead, naming the check, in `neutral`, as *Checks
 * pending* does. A stopped one
 * leads with the sends it spent, in the rung's own tone, since
 * the row is filed by the rung again.
 */
const withAutoMerge = <T extends TrakLabel>(
  trak: TrakSummaryDto,
  rung: Rung | undefined,
  own: T,
): T => {
  const pull = rung?.pull === undefined ? [] : [`#${String(rung.pull.number)}`]
  if (heldForApproval(trak, rung) && trak.autoMerge?.held !== undefined) {
    const words = ["Waiting for approval on GitHub", heldNames(trak.autoMerge.held), ...pull]
    return { ...own, label: words.join(" · "), tone: "neutral" }
  }
  if (autoMerging(trak, rung)) {
    return { ...own, label: leading("Auto-merge", own, ...pull), tone: "working" }
  }
  const stopped = trak.autoMerge?.stopped === undefined ? undefined : trak.autoMerge
  if (stopped === undefined || trak.parent !== undefined || trak.state._tag !== "Finished") {
    return own
  }
  return {
    ...own,
    label: leading(`Auto-merge stopped after ${String(stopped.sentBack)} sends`, own),
  }
}

const DEPLOY_WORDS: Record<Exclude<DeployDto, { answer: "none" }>["answer"], TrakLabel> = {
  live: { label: "Live", tone: "good" },
  "not-yet": { label: "Not live yet", tone: "working" },
  "gave-up": { label: "Failed", tone: "bad" },
}

/**
 * What the deploy's row says: the sweep's last answer where the script has run, and
 * *Not live yet* before it has — the branch has not merged, so nothing is live, which is
 * what the trak's own page says of it too.
 */
const deployWords = (deploy: DeployDto | undefined): TrakLabel =>
  DEPLOY_WORDS[deploy === undefined || deploy.answer === "none" ? "not-yet" : deploy.answer]

/** The wait's own words, or absent where the trak is not waiting. */
const waitWords = (trak: TrakSummaryDto): TrakLabel | undefined =>
  trak.waiting === undefined ? undefined : onDeploy(trak) ? deployWords(trak.deploy) : WAITING

/**
 * The action at the seam, where one is crossing: its progress as the quiet clause after
 * the state's own phrase, which already says *Stopping…*. Otherwise the preparation the
 * trak is in, where it is in one: the phrase itself at `Preparing`,
 * where *Preparing the worktree* says less than it does, and the quiet clause after the
 * state's own phrase everywhere else — a turn whose files are being copied, or that started
 * ahead of a setup still running, is still the state it is in.
 */
const withPreparing = (
  trak: TrakSummaryDto,
  own: TrakLabel,
): TrakLabel & { readonly aside: string | undefined } => {
  // The action at the seam first: it is what the engine is doing now, and the newest
  // operation wins where two overlap, which is the engine's own rule for the status.
  if (trak.seam !== undefined) return { ...own, aside: seamWords(trak.seam).line }
  if (trak.preparing === undefined) return { ...own, aside: undefined }
  const { label } = phaseWords(trak.preparing)
  return trak.state._tag === "Preparing"
    ? { label, tone: own.tone, aside: undefined }
    : { ...own, aside: label }
}

/**
 * Whether the viewer may press this trak's gates: its owner, a driver, and every viewer of
 * an engine that sends no level.
 */
const drives = (trak: TrakSummaryDto): boolean =>
  trak.level === undefined || trak.level === "owner" || trak.level === "drive"

/**
 * Whether the trak stands at a gate a person answers — the states *Needs you* holds.
 * Exhaustive, for `sectionOf`'s reason: a gate the engine grows would otherwise read as
 * not one, and a viewer who cannot answer it would be told it needs them.
 */
const atGate = (state: TrakStateDto): boolean => {
  switch (state._tag) {
    case "AwaitingProposal":
    case "AwaitingComposerAnswers":
    case "AwaitingComposerChat":
    case "AwaitingHuman":
      return true
    case "Preparing":
    case "Composing":
    case "AgentWorking":
    case "Stopping":
    case "CheckRunning":
    case "HandingOff":
    case "Spawning":
    case "AwaitingChildren":
    case "Joining":
    case "Committing":
    case "Effecting":
    case "ConditionRunning":
    case "Integrating":
    case "Merging":
    case "Finished":
    case "Failed":
    case "Abandoning":
    case "Closing":
    case "Merged":
    case "Closed":
    case "Abandoned":
      return false
  }
}

/**
 * A gate on a trak the viewer cannot drive, or an auto-merge there held for approval on
 * GitHub. It is its owner's to answer, so the row files
 * under *Shared with you*, says who it waits on in `neutral`, and offers no press: a trak
 * the viewer cannot drive never claims to need them.
 */
export const ownersGate = (trak: TrakSummaryDto, rung: Rung | undefined): boolean =>
  !drives(trak) && (atGate(trak.state) || heldForApproval(trak, rung))

/**
 * The status line, its tone, and whichever of the wait and the forge's answer was
 * displaced by the other.
 *
 * The rung's words where there is one and no wait, the state's own where there is neither
 * — exactly as every row read before there was a wait, with the preparation the trak is
 * in laid over them — so the only rows the wait changes are the ones it is on. A stopped wait is read first, before the deploy's answer and
 * before `waitFirst`: the aside follows the wait's own rule either way, gone on the
 * deploy and the rung's words elsewhere.
 *
 * An interrupted trak is read before all of it, and can carry neither: a wait and a rung
 * are both `Finished`'s, and nothing at `Finished` has a command in flight.
 *
 * `owner` is the login an `ownersGate` row says it waits on — `ownerLogin`. A surface with
 * no `people` leaves it out, and the row says *its owner* rather than a raw user id.
 */
export const rowWords = (
  trak: TrakSummaryDto,
  rung: Rung | undefined,
  owner?: string,
): TrakLabel & { readonly aside: string | undefined } => {
  if (runInterrupted(trak.state, trak.running)) return { ...STOPPED, aside: undefined }
  if (ownersGate(trak, rung)) return { ...waitingOn(owner), aside: undefined }
  const own = withAutoMerge(trak, rung, rung ?? trakLabel(trak.state, trak.branchMoved))
  const wait = waitWords(trak)
  if (wait === undefined) return withPreparing(trak, own)
  if (trak.waiting?.stopped === true) {
    return { ...GAVE_UP, aside: onDeploy(trak) ? undefined : rung?.label }
  }
  if (!waitFirst(trak, rung)) return { ...own, aside: wait.label }
  return { ...wait, aside: onDeploy(trak) ? undefined : rung?.label }
}

/**
 * The mark the row wears and whether its segment travels: the dashed ring while the wait
 * leads, the plain shield, still, while a check is held for approval, and `stateIcon`'s answer — the rung's on a finished row — everywhere else. Read
 * by `TrakMark`.
 *
 * An interrupted trak keeps its state's glyph with the segment stopped: the segment says
 * *this is happening now*, and nothing is.
 */
export const rowMark = (trak: TrakSummaryDto, rung: Rung | undefined): StateIcon => {
  if (waitFirst(trak, rung)) return WAITING_ICON
  if (heldForApproval(trak, rung)) return HELD_ICON
  const mark = stateIcon(trak.state, rung)
  return runInterrupted(trak.state, trak.running) ? { ...mark, running: false } : mark
}
