/**
 * A stopped trak, in words — the chip a row carries, the notice's head, what happened,
 * and what the press out of it is called and costs.
 *
 * **Two ways a trak stops, and one vocabulary for both.** The engine wrote an ending, which
 * is a `Failed` state and the whole of `failureWords`; or the process carrying a command
 * went away and nothing wrote anything, which is `stoppedWords`. They draw the same plate
 * and the same press, so their words are decided here together rather than one set here and
 * a sentence in a component.
 *
 * **Two axes, one map.** `Failure` says whose fault it is and `ApiErrorKind` says what
 * the API did, so a provider failure keys on the second and the other three kinds key on
 * the first. `${kind} failed` was one string doing all four jobs, and *provider failed*
 * is what a dropped connection read as.
 *
 * **Exhaustive, with no `default`** — `StepOutputView` is the precedent. A kind the
 * server grows is a `tsc` failure here rather than a notice with nothing in it.
 *
 * **`apiKind` absent is not `unclassified`.** Nothing said, and every failure recorded
 * before the field existed says nothing — so it lands on the same words as a shape the
 * classifier did not recognise, which is the honest answer for both.
 *
 * **A failure a runner verb caused leads with the runner's words**, whichever kind it is:
 * a checkout whose sandbox the provider's limit refused and a turn whose sandbox would
 * not start are both the runner speaking, and the script's own sentence is the one a
 * person can act on. The runner file and the verb ride beside it, and what the script
 * printed is behind a press — the provider's own text, kept for whoever wants it.
 *
 * **A spawn the runners-only guard refused leads with the guard**, ahead of the kind and of
 * any runner verb: nothing ran, so neither says anything true about it. The line is the
 * guard's own sentence, and the press says it lands in the same place until there is a
 * runner — a retry is the next step only once someone has added one.
 *
 * **A remake that left the sandbox's uncommitted changes behind leads with where they are**,
 * ahead of the kind: the checkout's own words say nothing is lost by trying again, and
 * here a retry starts from the branch without those changes. The ref is named under the
 * line, whole, so a person can copy it.
 *
 * **A failed setup leads with setup**, ahead of the kind: its kind is `worktree`, whose
 * words say the checkout could not be made, and that is false once a turn has run in it.
 * What the script printed is behind a press, as a runner's is.
 *
 * **A provider failure nobody named carries the provider's own text**, behind a press. Its
 * sentence says only that there is no name for it, and the causes behind it — a spawn that
 * failed, a `model:` naming no provider, a CLI that exited before answering — differ only
 * in that text. A classified kind's sentence says what to do, so its text stays off.
 *
 * **A write GitHub refused leads with GitHub**, on a checkout, archive or merge failure: the
 * head names the write and what it was to, GitHub's own lines follow, and the line is the
 * fix — get write access or sign in, then retry. A refused push at trak start or at a commit
 * is a `worktree` failure, and its kind's words blamed the checkout; here they do not. The
 * full original text is drawn faded under the fix line.
 *
 * It lives in `format/` because the chip is read by the list row and the detail header
 * alike, which is the same second use that moved `trakLabel` here.
 */

import type { TrakStateDto } from "../api/types"
import { type GitHubWords, githubWords, refusedHead } from "./github"

type Failed = Extract<TrakStateDto, { readonly _tag: "Failed" }>

/** What the notice over a stopped run says, whichever way it stopped. */
export interface NoticeWords {
  /** The same fact at the notice's length — the mono-caps mark above the sentence. */
  readonly head: string
  /** What happened, and whether running it again is worth anything. */
  readonly line: string
  /** What the press out of it is called. */
  readonly press: string
  /** What the press costs, beside it. */
  readonly says: string
  /** The runner verb behind it, where one failed — what is named under the line. */
  readonly runner?: RunnerWords
  /** The ref holding the sandbox's uncommitted changes, where a remake left them there. */
  readonly carried?: string
  /** What the project's setup script printed, where setup failed — drawn only on a press. */
  readonly setup?: string
  /** The provider's own failure text, where nothing classified it — drawn only on a press. */
  readonly unnamed?: string
  /** GitHub's lines and the original text, where GitHub refused a write — drawn in place of the line. */
  readonly github?: GitHubWords
  /**
   * The plate takes the waiting tone rather than the error one: the turn's CLI could not
   * run, and picking another model is an ordinary fix. Absent on every other stoppage.
   */
  readonly warn?: true
}

/** A runner verb's failure, past the sentence the line already carries. */
export interface RunnerWords {
  /** The runner file and the verb it was asked: `.orkestra/runner.sh create`. */
  readonly names: string
  /** Everything the script printed on stderr, drawn only on a press. */
  readonly printed: string
}

export interface FailureWords extends NoticeWords {
  /** The short form, scanned in a list beside a truncating title. */
  readonly chip: string
}

/**
 * What the press would re-run, keyed on whose failure it is.
 *
 * Position-relative rather than numbered: the notice is drawn at the position the trak
 * stopped at, so *this position* is a fact the reader can see, where a step index would
 * be a second copy of the map's own numbering. The two kinds that do not re-run a
 * position say what they do instead — a checkout that was never prepared has no position
 * to go back to, and an engine failure re-issues whatever command its position implies.
 */
const AGAIN = "Runs this position again, from the top."

/**
 * The other thing a press can cost: re-issuing whatever command the position implies
 * rather than re-running a turn. Shared by the engine's own failures and by a run nothing
 * is carrying, because it is the same act — `decide` reads where to pick up from off the
 * state in both.
 */
const PICKS_UP = "Picks it back up where it stopped."

/** What the provider did, for a failure it reported in-band. `undefined` is *nobody said*. */
const providerWords = (apiKind: Failed["apiKind"]): Omit<FailureWords, "press" | "says"> => {
  switch (apiKind) {
    case "interrupted":
      return {
        chip: "interrupted",
        head: "the agent was interrupted",
        line: "The connection dropped part-way through the agent's reply. Nothing it committed is lost — this position can be run again from the top.",
      }
    case "rate_limit":
      return {
        chip: "usage limit",
        head: "the API turned the agent away",
        line: "The usage limit was reached, so the agent never got an answer. Waiting is the fix; running it again now will land in the same place.",
      }
    case "overloaded":
      return {
        chip: "API busy",
        head: "the API was too busy",
        line: "The provider turned the request away rather than answering it. Running it again shortly usually works.",
      }
    case "server":
      return {
        chip: "API failed",
        head: "the API errored",
        line: "Something failed on the provider's side. It says nothing about the work — running the position again is the usual answer.",
      }
    case "auth":
      return {
        chip: "not signed in",
        head: "the agent could not sign in",
        line: "The claude CLI was not authorised. Fix that in a terminal, then run this again.",
      }
    case "unclassified":
    case undefined:
      return {
        chip: "provider failed",
        head: "the agent's CLI stopped",
        line: "Something went wrong between Orkestra and the API, and there is no name for it yet. It says nothing about the work.",
      }
  }
}

type CannotRun = NonNullable<Failed["cannotRun"]>

/** Why a turn's CLI could not run, at three lengths. */
export interface CannotRunWords {
  /** The short form: a disabled model row's label, and the chronology row's cause. */
  readonly cause: string
  readonly head: string
  readonly line: string
}

/** Said of a turn that never started, where no edit can have been made. */
const UNTOUCHED = "Nothing of the work was touched."

/**
 * The four causes the engine classifies, worded for the CLI that failed — `codex`, off the
 * failed step's model. `undefined` where there is no step model to read it off, which is
 * the composer's turn: the words then say *the agent's CLI*.
 *
 * **No fix line.** Each cause has one — install it, sign in, ask the host — and the
 * person chose the head and the cause alone: the presses below are the fix.
 */
export const cannotRunWords = (why: CannotRun, cli: string | undefined): CannotRunWords => {
  const tool = cli ?? "the agent's CLI"
  const Tool = cli === undefined ? "The agent's CLI" : `The ${cli} CLI`
  const short = cli ?? "CLI"
  switch (why) {
    case "missing":
      return {
        cause: `${short} not installed`,
        head: `${tool} is not installed here`,
        line: `${Tool} is not on this machine, so the turn never started. ${UNTOUCHED}`,
      }
    case "signed_out":
      return {
        cause: `${short} not signed in`,
        head: `${tool} is not signed in`,
        line: `${Tool} ran, but its provider refused it: it has no sign-in here.`,
      }
    case "no_credential":
      return {
        cause: `no ${short} credential`,
        head: cli === undefined ? "no credential for you" : `no ${cli} credential for you`,
        line: `This host handed the turn no ${cli === undefined ? "" : `${cli} `}credential, so it could not sign in. ${UNTOUCHED}`,
      }
    case "host_refused":
      return {
        cause: "blocked on this host",
        head: `the host refused ${tool}`,
        line: `This host does not give you ${cli ?? "this CLI's"} access, so the turn was refused before it started. ${UNTOUCHED}`,
      }
  }
}

/**
 * Which archive stopped, as the sentence that opens the line. *On its branch* rather than
 * *not merged* for a close: a pull request GitHub merged also arrives as `closed`, because
 * the forge is asked after the teardown.
 */
const archivedWork = (archiving: Failed["archiving"]): string => {
  switch (archiving) {
    case "merged":
      return "The work is merged. "
    case "closed":
      return "The work is on its branch. "
    case "abandoned":
      return "The trak was being abandoned. "
    case undefined:
      return ""
  }
}

const kindWords = (state: Failed): Omit<FailureWords, "press"> => {
  switch (state.kind) {
    case "provider":
      return { ...providerWords(state.apiKind), says: AGAIN }
    // The composer's own turn reads as the composer's: it planned nothing, so *the work*
    // and *what it said above* are not there to point at.
    case "agent":
      return state.recompose === "composer"
        ? {
            chip: "the orchestrator gave up",
            head: "the orchestrator gave up",
            line: "It stopped on the plan rather than on the way it was being run. Running it again on the same conversation usually lands here twice.",
            says: AGAIN,
          }
        : {
            chip: "the agent gave up",
            head: "the agent gave up",
            line: "It stopped on the work rather than on the way it was being run. What it said above is the reason — running it again unchanged usually lands here twice.",
            says: AGAIN,
          }
    case "worktree":
      return {
        chip: "checkout failed",
        head: "the checkout could not be prepared",
        line: "git, or this project's .orkestra/worktrees/setup.sh, did not finish. Every step kept so far is on the trak's branch, so there is nothing to lose by trying again.",
        says: "Prepares the checkout again.",
      }
    // Everything a person asked for has run, so the line opens on where the work is —
    // which the archive does not change — and names `teardown.sh` beside git rather than
    // alone: a failure while abandoning can be the commit that comes before the teardown.
    case "archive":
      return {
        chip: "archive failed",
        head: "the checkout could not be archived",
        line: `${archivedWork(state.archiving)}git, or this project's .orkestra/worktrees/teardown.sh, did not finish taking the checkout away. Nothing about the work is lost.`,
        says: "Runs the archive again.",
      }
    // Git's own sentence is on the event and `MergeRefused` draws it under this line,
    // naming the files in the way — so the line says whose tree it is rather than
    // repeating them. The press is the finishing card's own Merge, not a restart on a
    // notice: `restartOffered` withholds that one here.
    case "merge":
      return {
        chip: "merge refused",
        head: "the merge was refused",
        line: "git would not merge this branch into its destination. The work is intact on its branch; what is in the way is in the tree it was merging into, and git names it below.",
        says: "Runs the merge again.",
      }
    // An effect that could not act — the shipped one GitHub refused as often as one this
    // project wrote — so the line names neither: what fixes it is in what the effect
    // printed, on its own event and drawn above this, and naming it twice would be the
    // notice and the card saying the same thing.
    case "project":
      return {
        chip: "an effect failed",
        head: "an effect could not do it",
        line: "An effect this step declares was asked to act outside the checkout and could not. The agent did not cause it and cannot fix it — what the effect printed is above.",
        says: "Runs this step's effects again.",
      }
    case "engine":
      return {
        chip: "Orkestra broke",
        head: "Orkestra broke",
        line: "An invariant in the engine broke. A retry will most likely land in the same place.",
        says: PICKS_UP,
      }
  }
}

type RunnerFailure = NonNullable<Failed["runner"]>

type GitHubFailed = NonNullable<Failed["github"]>

/**
 * A write GitHub refused, in place of the kind's head and line. The press costs what the
 * kind's does, except a checkout's: what it runs again is the push GitHub refused.
 */
const githubFailedWords = (
  github: GitHubFailed,
  state: Failed,
  says: string,
): Pick<FailureWords, "chip" | "head" | "line" | "says" | "github"> => {
  // A refused landing's press is the finishing card's own Merge, not a restart.
  const words = githubWords(github, state.error, state.kind === "merge" ? "merge again" : "retry")
  return {
    chip: "GitHub refused",
    head: refusedHead(github),
    line: words.fix,
    says: state.kind === "worktree" ? "Tries the push again." : says,
    github: words,
  }
}

/** What a runner's failure says, in place of the kind's words — the chip kept where the kind's says it. */
const runnerWords = (
  runner: RunnerFailure,
  chip: string,
): Pick<FailureWords, "chip" | "head" | "line" | "runner"> => {
  const named = {
    line: runner.said,
    runner: { names: `${runner.file} ${runner.verb}`, printed: runner.stderr },
  }
  switch (runner.kind) {
    case "limited":
      return { chip: "provider limit", head: "the sandbox provider's limit was reached", ...named }
    case "unreachable":
      return {
        chip: "provider unreachable",
        head: "the sandbox provider could not be reached",
        ...named,
      }
    case "absent":
      return { chip: "sandbox gone", head: "the sandbox is gone", ...named }
    case "lost":
      return { chip: "sandbox unreachable", head: "the sandbox could not be reached", ...named }
    case "failed":
      return { chip, head: "the runner failed", ...named }
  }
}

/** A spawn the runners-only guard refused, in place of the kind's words and any runner's. */
const runnersOnlyWords = (sentence: string): Omit<FailureWords, "press"> => ({
  chip: "runners only",
  head: "refused by --runners-only",
  line: sentence,
  says: "Refused again until the project or the host has a runner.sh.",
})

/** A remake that kept the uncommitted changes at `ref` and did not put them back. */
const carriedWords = (ref: string): Omit<FailureWords, "press"> => ({
  chip: "changes left behind",
  head: "the uncommitted changes did not come across",
  line: "The trak's sandbox was made again, and the uncommitted changes it held were not put back in the new one. They are kept in this project's repository, as one commit over the trak's branch, at the ref below. Until it is applied or deleted, the sandbox is not rebuilt.",
  says: "Starts again from the trak's branch, without those changes.",
  carried: ref,
})

/** A setup script that failed, beside the work or before it, with what it printed. */
const setupWords = (printed: string): Omit<FailureWords, "press"> => ({
  chip: "setup failed",
  head: "the project's setup.sh failed",
  line: "This project's .orkestra/worktrees/setup.sh did not finish, so the checkout has nothing it installs, and any turn running beside it was stopped. Every step kept so far is on the trak's branch.",
  says: "Runs setup.sh again, then the work it stopped.",
  setup: printed,
})

/** The provider's own text, where nothing named the failure — nothing for any other. */
const unnamedText = (state: Failed): Pick<FailureWords, "unnamed"> =>
  state.kind === "provider" && (state.apiKind === undefined || state.apiKind === "unclassified")
    ? { unnamed: state.error }
    : {}

/**
 * Every failure takes the same press, because each is a trak the engine wrote an ending
 * for and `failedFrom` knows the position to re-enter at. `cli` names the failed step's
 * CLI in a cannot-run failure's words, and is read nowhere else. Which kind it is decides only
 * what that costs — and, for a refused merge, that the press is drawn on the finishing
 * card rather than on a notice.
 */
export const failureWords = (state: Failed, cli?: string): FailureWords => {
  if (state.runnersOnly !== undefined)
    return { ...runnersOnlyWords(state.runnersOnly), press: "Restart" }
  if (state.carried !== undefined) return { ...carriedWords(state.carried), press: "Restart" }
  if (state.setup !== undefined) return { ...setupWords(state.setup), press: "Restart" }
  const words = kindWords(state)
  // The chip stays the kind's: the list's chip for a cannot-run failure is not designed yet.
  if (state.kind === "provider" && state.cannotRun !== undefined) {
    const { head, line } = cannotRunWords(state.cannotRun, cli)
    return { ...words, head, line, warn: true, press: "Restart" }
  }
  if (state.runner !== undefined)
    return { ...words, ...runnerWords(state.runner, words.chip), press: "Restart" }
  if (state.github !== undefined)
    return { ...words, ...githubFailedWords(state.github, state, words.says), press: "Restart" }
  return { ...words, ...unnamedText(state), press: "Restart" }
}

/**
 * The one stoppage with no ending behind it: a command was in flight and the process that
 * would have finished it is gone.
 *
 * **A constant rather than a function, because there is nothing to key on.** The state is
 * whichever command was running and says nothing about why nobody is holding it — killing
 * `pnpm ui` mid-turn and a `pnpm ork` that died leave the same pair, and neither is worth
 * telling apart in a sentence.
 *
 * The chip is what the list row says, under *Errors* beside the failures: the wire still
 * names the command that was running, and a row reading it off the state would say
 * *Working…* about a trak nothing is working on.
 */
export const stoppedWords: FailureWords = {
  chip: "stopped",
  head: "nothing is carrying this trak",
  line: "A command was in flight and the process that would have finished it is gone. Nothing recovers that on its own — the trak sits where it is until somebody picks it back up.",
  press: "Resume",
  says: PICKS_UP,
}

/** What the recompose beside a failure's restart says: the press, and its confirmation. */
export interface RecomposeWords {
  /** On the plate, with the ellipsis that says a confirmation follows. */
  readonly press: string
  readonly heading: string
  /** What it costs, as the confirmation's one line. */
  readonly says: string
  /** The confirmation's own press. */
  readonly send: string
  readonly placeholder: string
}

/**
 * The recompose's words, keyed on whose turn failed. A failed composer turn has no step
 * edits to drop — a step's are committed at its boundary — so its line says less.
 */
export const recomposeWords = (at: "step" | "composer"): RecomposeWords => ({
  press: "Recompose…",
  heading: "Send the rest of the plan back to the orchestrator?",
  says:
    at === "composer"
      ? "Starts the orchestrator again on a fresh session. The new plan stops for you."
      : "Drops this turn’s edits and sends the rest of the plan back to the orchestrator on a fresh session. The new plan stops for you.",
  send: "Recompose",
  placeholder: "Anything the orchestrator should know — optional",
})
