// The git bar's memory: when this engine last fetched, the press that last failed, and
// the one fetch everybody asking shares.
//
// Here rather than in `vcs/` for `deploys.ts`'s reason: git holds the refs and this holds
// what no ref records — whether this engine's own fetch went through, and when. A fetch
// run in a terminal moves the refs too, and says nothing about whether ours failed.
//
// **The automatic fetch rides the status read, never a timer.** `status` starts one when
// the last began over `FETCH_STALE_AFTER` ago, so fetching happens only while a screen is
// polling — the person's credentials are not used against their remote while nobody is
// looking. A daemon restart forgets all of it, and the first read after one fetches.
//
// **The automatic fetch also fast-forwards, where that is free.** Once it lands, the branch
// tracking `origin/<default>` is pulled if it is clean, behind and has no commits of its
// own — so a person who forgot to pull does not start work on a stale base. It never
// reconciles and never stashes, and the bar is told how many commits came down, so files
// do not change under an editor without a word. A fetch a person presses does not.
//
// **A merge through the engine is the other trigger**: `afterMerge` fetches and then
// pulls or reconciles where that is free, because the person's next press after a merge
// is almost always that one.

import {
  Clock,
  Context,
  Deferred,
  Duration,
  Effect,
  Either,
  Fiber,
  Layer,
  Ref,
  Scope,
} from "effect"
import {
  type BranchName,
  type HostStatus,
  type StashedPress,
  StashedSync,
  type SyncRefusal,
  updateAfterMerge,
} from "../vcs/index.js"
import type { GitFailed } from "../vcs/types/errors.js"
import type { GitHubRefused } from "../vcs/types/github-refused.js"
import { Vcs, type VcsShape } from "../vcs/ports/vcs.js"
import { type WorkCount, workCount } from "./engine-actions.js"

/** How old the last fetch may be before a status read starts another. */
export const FETCH_STALE_AFTER = Duration.minutes(5)

/** `set-head` is the repair of an unset `origin/HEAD`: pressed, or run after a fetch. */
type GitAction = "fetch" | "pull" | "reconcile" | "push" | "set-head"

/** A press that git refused to carry out, in git's own words. */
export interface GitFailure {
  readonly action: GitAction
  readonly message: string
  /** When it failed, epoch milliseconds. */
  readonly at: number
  /** GitHub's refusal, where a push GitHub refused is what failed. */
  readonly github?: GitHubRefused
}

/** The newest fast-forward the automatic fetch made: onto what, how far, and when. */
export interface AutoPulled {
  readonly upstream: string
  readonly commits: number
  /** When it landed, epoch milliseconds. */
  readonly at: number
}

/** Everything the bar draws: git's answer, and this engine's memory beside it. */
export interface HostGitView {
  readonly status: HostStatus
  readonly fetchedAt?: number
  readonly fetching: boolean
  readonly failure?: GitFailure
  readonly pulled?: AutoPulled
}

/**
 * What a press came to, where git did not fail it: nothing to say, the refusal that
 * stopped it, or the files whose changes a stash still holds because putting them back
 * would conflict with what the press brought down.
 */
export interface Pressed {
  readonly refusal?: SyncRefusal
  readonly kept?: readonly [string, ...string[]]
  /** The default branch a `set-head` press found `origin` naming. */
  readonly named?: BranchName
}

/** Whether to set a dirty tree aside for the press and put it back after. */
export interface How {
  readonly stash: boolean
}

export interface HostGitShape {
  /**
   * The bar now — starting a fetch first, without waiting on it, when the last is stale,
   * and the fast-forward after it where that is free.
   */
  readonly status: Effect.Effect<HostGitView, GitFailed>
  /**
   * The four presses. Each answers what it came to — **a git failure is not an error
   * here**: it is recorded as `failure` and read with the next `status`, which is where
   * the bar shows it. A press run around a stash fails under its own name, so `failure`
   * says *pull* or *reconcile* either way.
   *
   * **Each runs to its end once started, and interrupting the caller only stops the
   * wait.** A pull, a reconcile and a push write to a person's checkout, and half of one
   * is worse than none.
   */
  readonly fetch: Effect.Effect<Pressed>
  readonly pull: (how: How) => Effect.Effect<Pressed>
  readonly reconcile: (how: How) => Effect.Effect<Pressed>
  readonly push: Effect.Effect<Pressed>
  /**
   * Set `origin/HEAD` from `origin` where it is unset — `Vcs.repairDefaultBranch`. Writes
   * one ref and no file, so it takes no turn with the presses that write.
   */
  readonly setHead: Effect.Effect<Pressed>
  /**
   * Bring the checkout up to a pull request that has just merged into `base` — a fresh
   * fetch, then the plain pull or reconcile `updateAfterMerge` picks, never a stash.
   * Returns at once: the update runs on the layer's scope, so a merge's answer does not
   * wait on the remote. It takes turns with the presses that write, as they do with each
   * other. A refusal is dropped, since the bar's counts already say it; a git
   * failure is recorded as a press's is.
   */
  readonly afterMerge: (base: string) => Effect.Effect<void>
  /**
   * Whether a fetch, an update or a press is going — from when it is asked for until it has
   * ended, its wait for a fetch or for its turn to write included. A read: it starts
   * nothing. An update is counted by the time `afterMerge` returns.
   */
  readonly busy: Effect.Effect<boolean>
}

export class HostGit extends Context.Tag("app/HostGit")<HostGit, HostGitShape>() {}

type Outcome = Either.Either<Pressed, GitFailed>

const NOTHING: Pressed = {}

const refusedOr = (refusal: SyncRefusal | undefined): Pressed =>
  refusal === undefined ? NOTHING : { refusal }

const stashedOr = StashedSync.$match({
  Refused: ({ refusal }): Pressed => ({ refusal }),
  Restored: (): Pressed => NOTHING,
  Kept: ({ files }): Pressed => ({ kept: files }),
})

interface Memory {
  readonly fetchedAt?: number
  /** When the newest fetch began, finished or not — what staleness is measured from. */
  readonly askedAt?: number
  readonly failure?: GitFailure
  readonly pulled?: AutoPulled
  readonly running?: Deferred.Deferred<Outcome>
}

/** The memory after `action` came back: a failure replaces any; a success clears its own. */
const settled = (memory: Memory, action: GitAction, outcome: Outcome, at: number): Memory => {
  if (Either.isLeft(outcome)) {
    const { message, github } = outcome.left
    return {
      ...memory,
      failure: { action, message, at, ...(github === undefined ? {} : { github }) },
    }
  }
  const { failure, ...rest } = memory
  return failure === undefined || failure.action !== action ? memory : rest
}

/** What an update writes with: git, the bar's memory, and the presses' own two. */
interface Writer {
  readonly vcs: VcsShape
  readonly held: Ref.Ref<Memory>
  readonly attempt: (
    action: GitAction,
    press: Effect.Effect<Pressed, GitFailed>,
  ) => Effect.Effect<Outcome>
  readonly writing: Effect.Semaphore
}

/**
 * Bring the checkout up to what `fetched` brought down, once it has: the plain press
 * `updateAfterMerge` picks for `base`, run through `attempt` so a git failure lands on
 * the bar. A refusal is dropped, since the bar's counts already say it.
 *
 * `automatic` is the automatic fetch's update: a pull and nothing else — a branch both
 * ahead and behind is the person's to reconcile — and one that lands is kept as
 * `pulled`, which is how the bar says the checkout moved. `base` is read after the
 * fetch, and no `base` is no update: an unset `origin/HEAD` is not guessed at.
 *
 * **The status is read under `writing`, not before it**, so an update that waited on a
 * press reads the checkout that press left — never a tree a stash press has only set
 * clean for the moment.
 */
const updateTo = (
  { vcs, held, attempt, writing }: Writer,
  fetched: Effect.Effect<Outcome>,
  base: Effect.Effect<string | undefined>,
  automatic: boolean,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    const fetch = yield* fetched
    if (Either.isLeft(fetch) || fetch.right.refusal !== undefined) return
    const onto = yield* base
    if (onto === undefined) return
    yield* writing.withPermits(1)(
      Effect.gen(function* () {
        // A status git cannot read is the bar's own next read to report.
        const read = yield* Effect.either(vcs.hostStatus())
        if (Either.isLeft(read)) return
        const action = updateAfterMerge(read.right, onto)
        if (action === undefined || (automatic && action !== "pull")) return
        const plain = action === "pull" ? vcs.pull() : vcs.reconcile()
        const outcome = yield* attempt(action, Effect.map(plain, refusedOr))
        const { upstream } = read.right
        if (!automatic || upstream === undefined) return
        if (Either.isLeft(outcome) || outcome.right.refusal !== undefined) return
        const at = yield* Clock.currentTimeMillis
        const pulled = { upstream: upstream.name, commits: upstream.behind, at }
        yield* Ref.update(held, (memory) => ({ ...memory, pulled }))
      }),
    )
  })

/**
 * The default branch's name, or nothing where `origin/HEAD` is unset — or where git
 * could not say, which is no answer either: an update onto a guessed branch moves the
 * wrong one.
 */
const defaultBase = (vcs: VcsShape): Effect.Effect<string | undefined> =>
  Effect.map(Effect.either(vcs.defaultBranch()), (named) =>
    Either.isRight(named) ? named.right : undefined,
  )

/** The repair of an unset `origin/HEAD`, recorded under `set-head` as a press is. */
const repairing = ({ vcs, attempt }: Writer): Effect.Effect<Outcome> =>
  attempt(
    "set-head",
    Effect.map(vcs.repairDefaultBranch(), (named): Pressed =>
      named === undefined ? NOTHING : { named },
    ),
  )

/**
 * `repair`, where the status says `origin/HEAD` is unset — never where it is set, or where
 * `origin` has no branch for it to name. A status git cannot read is the bar's own next
 * read to report.
 */
const repairIfUnset = (vcs: VcsShape, repair: Effect.Effect<Outcome>): Effect.Effect<void> =>
  Effect.gen(function* () {
    const read = yield* Effect.either(vcs.hostStatus())
    if (Either.isRight(read) && read.right.originHead === "unset") yield* repair
  })

/**
 * Run a press that writes to the checkout to its end, whoever stops waiting for it.
 *
 * **On the layer's scope, never the caller's.** The HTTP server interrupts a handler
 * when its browser goes away — a reload, a closed tab, a phone putting the page to
 * sleep — and an interruption is not a failure, so nothing that answers a failed
 * press runs for one: a stash press stopped between its stash and its restore leaves
 * a person's changes in the stash, and a merge stopped mid-way is never aborted. So
 * the press is this layer's fiber and the request only joins it; interrupting the
 * join leaves the press running, and what it came to is still recorded.
 */
const toTheEnd = (
  work: WorkCount,
  scope: Scope.Scope,
  press: Effect.Effect<Pressed>,
): Effect.Effect<Pressed> => Effect.flatMap(work.forkIn(press, scope), Fiber.join)

/** What a press answers: what it came to, or nothing where git failed it. */
const answered = (outcome: Outcome): Pressed => (Either.isRight(outcome) ? outcome.right : NOTHING)

/**
 * The fetch in flight, or a new one, and whether this call started it. `Ref.modify`
 * decides both in one step, so two readers finding the last fetch stale together
 * start one. Forked into the layer's scope rather than the request's, so a tab
 * closing mid-fetch does not kill the fetch another is waiting on — and `running` is
 * cleared however it ends.
 *
 * **Cleared before the waiters are answered**, so one woken by this fetch that asks
 * for another never finds this one still in flight — which `afterMerge` relies on.
 */
const beginFetch = (
  held: Ref.Ref<Memory>,
  work: WorkCount,
  scope: Scope.Scope,
  fetchOnce: Effect.Effect<Outcome>,
): Effect.Effect<readonly [Deferred.Deferred<Outcome>, boolean]> =>
  Effect.gen(function* () {
    const fresh = yield* Deferred.make<Outcome>()
    const now = yield* Clock.currentTimeMillis
    const [deferred, started] = yield* Ref.modify(
      held,
      (memory): readonly [readonly [Deferred.Deferred<Outcome>, boolean], Memory] =>
        memory.running === undefined
          ? [[fresh, true], { ...memory, running: fresh, askedAt: now }]
          : [[memory.running, false], memory],
    )
    if (started) {
      const fetching = fetchOnce.pipe(
        Effect.ensuring(
          Ref.update(held, (memory) => {
            const { running: _, ...rest } = memory
            return rest
          }),
        ),
        Effect.flatMap((outcome) => Deferred.succeed(deferred, outcome)),
      )
      yield* work.forkIn(fetching, scope)
    }
    return [deferred, started] as const
  })

/**
 * A fetch that began after now. One already in flight began before the merge and may
 * not carry it, so it is waited out rather than shared; one a poll starts after that
 * is shared, since it began after the merge too.
 */
const freshFetch = (
  held: Ref.Ref<Memory>,
  shared: Effect.Effect<Deferred.Deferred<Outcome>>,
): Effect.Effect<Outcome> =>
  Effect.gen(function* () {
    const before = (yield* Ref.get(held)).running
    if (before !== undefined) yield* Deferred.await(before)
    return yield* Deferred.await(yield* shared)
  })

export const HostGitLayer = Layer.scoped(
  HostGit,
  Effect.gen(function* () {
    const vcs = yield* Vcs
    const scope = yield* Scope.Scope
    const held = yield* Ref.make<Memory>({})
    const work = yield* workCount
    /**
     * One write to the checkout at a time: a pull, a reconcile, a push, a stash press, the
     * update after a merge or the one after the automatic fetch. Taken after the fetch
     * answers, so a press waiting on a fetch never holds up another — and two git
     * commands never race for `index.lock`.
     */
    const writing = yield* Effect.makeSemaphore(1)

    /**
     * Run one press and record what came of it. The `GitFailed` is caught whole on
     * purpose: every cause — a remote that refused, no network, a lock another git
     * holds — is the same answer to a person, which is git's own sentence on the bar.
     */
    const attempt = (
      action: GitAction,
      press: Effect.Effect<Pressed, GitFailed>,
    ): Effect.Effect<Outcome> =>
      Effect.gen(function* () {
        const outcome = yield* Effect.either(press)
        const at = yield* Clock.currentTimeMillis
        yield* Ref.update(held, (memory) => settled(memory, action, outcome, at))
        return outcome
      })

    const writer: Writer = { vcs, held, attempt, writing }

    const repair = repairing(writer)

    /**
     * A fetch that lands repairs an unset `origin/HEAD` before it answers, so the update
     * after it reads the default branch that repair named. A repair that fails is the
     * bar's `set-head` failure and nothing else: the fetch itself went through.
     */
    const fetchOnce: Effect.Effect<Outcome> = Effect.gen(function* () {
      const outcome = yield* attempt("fetch", Effect.map(vcs.fetch(), refusedOr))
      const at = yield* Clock.currentTimeMillis
      if (Either.isRight(outcome) && outcome.right.refusal === undefined) {
        yield* Ref.update(held, (memory) => ({ ...memory, fetchedAt: at }))
        yield* repairIfUnset(vcs, repair)
      }
      return outcome
    })

    const begin = beginFetch(held, work, scope, fetchOnce)

    const shared = Effect.map(begin, ([deferred]) => deferred)

    const fetch: Effect.Effect<Pressed> = Effect.flatMap(shared, (deferred) =>
      Effect.map(Deferred.await(deferred), answered),
    )

    /**
     * **The memory is read before git is**, and the order is the point: a fetch that
     * finished before the snapshot is in the refs git is then asked about, so `fetching:
     * false` never comes with counts from before it. The other order could read the refs
     * mid-fetch and the memory after it, and draw stale counts as settled.
     */
    const status: Effect.Effect<HostGitView, GitFailed> = Effect.gen(function* () {
      const { askedAt, fetchedAt, failure, pulled, running } = yield* Ref.get(held)
      const git = yield* vcs.hostStatus()
      const now = yield* Clock.currentTimeMillis
      const stale = askedAt === undefined || now - askedAt >= Duration.toMillis(FETCH_STALE_AFTER)
      const started = git.origin && stale
      if (started) {
        // Counted across both forks, so the fetch never ends before its update is counted.
        yield* work.during(
          Effect.gen(function* () {
            const [deferred, began] = yield* begin
            if (!began) return
            const fetched = Deferred.await(deferred)
            yield* work.forkIn(updateTo(writer, fetched, defaultBase(vcs), true), scope)
          }),
        )
      }
      return {
        status: git,
        ...(fetchedAt === undefined ? {} : { fetchedAt }),
        fetching: started || running !== undefined,
        ...(failure === undefined ? {} : { failure }),
        ...(pulled === undefined ? {} : { pulled }),
      }
    })

    /**
     * Fetch, then bring the branch to what came down — what `git pull` is, fast-forward
     * for `pull` and a merge for `reconcile`. A fetch that failed stops it, with the
     * fetch's failure on the bar: what would be pulled is not known. No `origin` is no
     * stop, since the upstream may be on another remote.
     */
    const afterFetch = (
      action: StashedPress,
      plain: Effect.Effect<SyncRefusal | undefined, GitFailed>,
      how: How,
    ): Effect.Effect<Pressed> =>
      toTheEnd(
        work,
        scope,
        Effect.gen(function* () {
          const fetched = yield* Deferred.await(yield* shared)
          if (Either.isLeft(fetched)) return NOTHING
          const press = how.stash
            ? Effect.map(vcs.stashAnd(action), stashedOr)
            : Effect.map(plain, refusedOr)
          return answered(yield* writing.withPermits(1)(attempt(action, press)))
        }),
      )

    const push: Effect.Effect<Pressed> = toTheEnd(
      work,
      scope,
      Effect.map(
        writing.withPermits(1)(attempt("push", Effect.map(vcs.push(), refusedOr))),
        answered,
      ),
    )

    return {
      status,
      fetch,
      pull: (how) => afterFetch("pull", vcs.pull(), how),
      reconcile: (how) => afterFetch("reconcile", vcs.reconcile(), how),
      push,
      setHead: work.during(Effect.map(repair, answered)),
      afterMerge: (base) =>
        Effect.asVoid(
          work.forkIn(
            updateTo(writer, freshFetch(held, shared), Effect.succeed(base), false),
            scope,
          ),
        ),
      busy: work.going,
    } satisfies HostGitShape
  }),
)
