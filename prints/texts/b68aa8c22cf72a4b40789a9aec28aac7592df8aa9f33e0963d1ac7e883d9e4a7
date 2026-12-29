// A press that writes to the project checkout runs to its end whoever stops waiting.
//
// The HTTP server interrupts a handler when its browser goes away, and a stash press
// interrupted between its stash and its restore leaves a person's changes in the stash
// with nothing on any screen saying so. What is pinned here is `HostGit`'s half: the
// press is the layer's fiber, and the caller only waits on it. The `Vcs` is a fake that
// stops between the two halves, because the point is where the interruption lands.
//
// The update after a merge is pinned here too: which press it makes, that it never
// stashes, and that the fetch it reads began after the merge. So is the fast-forward after
// the automatic fetch: which checkouts it pulls, and that it says so on the bar.

import { Deferred, Effect, Fiber, Layer, Ref, Schedule } from "effect"
import { describe, expect, it } from "vitest"
import { NoVcsLayer } from "../vcs/adapters/none.js"
import {
  BranchName,
  CommitSha,
  HostHead,
  type HostStatus,
  StashedSync,
  SyncRefusal,
} from "../vcs/index.js"
import { Vcs } from "../vcs/ports/vcs.js"
import { GitFailed } from "../vcs/types/errors.js"
import { HostGit, HostGitLayer, type HostGitView } from "./host-git.js"

/** Where a stash press stands: its two halves, and the gate held between them. */
interface Halves {
  readonly stashed: Deferred.Deferred<void>
  readonly gate: Deferred.Deferred<void>
  readonly restored: Ref.Ref<boolean>
}

/**
 * A repository behind its upstream whose stash press stashes, waits at `gate`, puts the
 * changes back and then fails as git would — so the press's outcome is one the bar keeps.
 */
const stoppingVcs = (halves: Halves) =>
  Layer.effect(
    Vcs,
    Effect.map(Vcs, (none) => ({
      ...none,
      hostStatus: () =>
        Effect.succeed({
          head: HostHead.Branch({ name: BranchName.make("main") }),
          origin: true,
          upstream: { name: "origin/main", ahead: 0, behind: 1 },
        }),
      fetch: () => Effect.succeed(undefined),
      stashAnd: () =>
        Effect.gen(function* () {
          yield* Deferred.succeed(halves.stashed, undefined)
          yield* Deferred.await(halves.gate)
          yield* Ref.set(halves.restored, true)
          return yield* Effect.fail(new GitFailed({ op: "pull", reason: "the merge failed" }))
        }),
    })),
  ).pipe(Layer.provide(NoVcsLayer))

/** Poll the bar, as a screen does, until it carries what the press came to. */
const ended = (status: Effect.Effect<HostGitView, GitFailed>) =>
  status.pipe(
    Effect.filterOrFail(
      (view) => view.failure !== undefined,
      () => "the press has not ended",
    ),
    Effect.retry(Schedule.spaced("5 millis")),
    Effect.timeout("5 seconds"),
  )

describe("a git bar press whose caller goes away", () => {
  it("still restores the stash and records what the press came to", async () => {
    await Effect.runPromise(
      Effect.gen(function* () {
        const halves: Halves = {
          stashed: yield* Deferred.make<void>(),
          gate: yield* Deferred.make<void>(),
          restored: yield* Ref.make(false),
        }
        yield* Effect.gen(function* () {
          const git = yield* HostGit
          const caller = yield* Effect.fork(git.pull({ stash: true }))
          yield* Deferred.await(halves.stashed)

          // The browser reloads: the request's fiber is interrupted, mid-press.
          yield* Fiber.interrupt(caller)
          expect(yield* Ref.get(halves.restored)).toBe(false)

          yield* Deferred.succeed(halves.gate, undefined)
          const after = yield* ended(git.status)
          expect(yield* Ref.get(halves.restored)).toBe(true)
          expect(after.failure).toMatchObject({ action: "pull", message: "pull: the merge failed" })
        }).pipe(Effect.provide(HostGitLayer.pipe(Layer.provide(stoppingVcs(halves)))))
      }).pipe(Effect.scoped),
    )
  })
})

/** How the checkout stands, and what its pull or reconcile answers. */
interface Checkout {
  readonly upstream: NonNullable<HostStatus["upstream"]>
  readonly answers?: SyncRefusal | "fails"
  /** Held open by the first fetch until it is done. */
  readonly firstFetch?: Deferred.Deferred<void>
  /** What is checked out — `main` where absent. */
  readonly head?: HostHead
  /** The branch `origin/HEAD` names — unset where absent. */
  readonly base?: string
}

/**
 * A repository, on `main` unless `checkout` says otherwise, that records every git call it
 * is asked for — reading `origin/HEAD` as `default`. A stash press
 * records its stash and its restore with a pause between them, and a pull or reconcile
 * pauses before it records — where one write would land inside another if the two did
 * not take turns.
 */
const recordingVcs = (checkout: Checkout, calls: Ref.Ref<readonly string[]>) => {
  const record = (call: string) =>
    Ref.modify(calls, (all): readonly [number, readonly string[]] => [all.length, [...all, call]])
  // A pause before the fast-forward, so a stash press not taking turns would land in it.
  const press = (call: "pull" | "reconcile") =>
    Effect.flatMap(Effect.zipRight(Effect.sleep("5 millis"), record(call)), () =>
      checkout.answers === "fails"
        ? Effect.fail(new GitFailed({ op: call, reason: "index.lock exists" }))
        : Effect.succeed(checkout.answers),
    )
  return Layer.effect(
    Vcs,
    Effect.map(Vcs, (none) => ({
      ...none,
      hostStatus: () =>
        Effect.as(record("status"), {
          head: checkout.head ?? HostHead.Branch({ name: BranchName.make("main") }),
          origin: true,
          upstream: checkout.upstream,
        }),
      fetch: () =>
        Effect.gen(function* () {
          const before = yield* record("fetch")
          if (before === 0 && checkout.firstFetch !== undefined) {
            yield* Deferred.await(checkout.firstFetch)
          }
          return undefined
        }),
      defaultBranch: () =>
        Effect.as(
          record("default"),
          checkout.base === undefined ? undefined : BranchName.make(checkout.base),
        ),
      pull: () => press("pull"),
      reconcile: () => press("reconcile"),
      push: () => Effect.as(record("push"), undefined),
      stashAnd: () =>
        Effect.gen(function* () {
          yield* record("stash")
          yield* Effect.sleep("20 millis")
          yield* record("restore")
          return StashedSync.Restored()
        }),
    })),
  ).pipe(Layer.provide(NoVcsLayer))
}

/** Wait until `calls` holds `count` of `call`. */
const recorded = (calls: Ref.Ref<readonly string[]>, call: string, count = 1) =>
  Ref.get(calls).pipe(
    Effect.filterOrFail(
      (all) => all.filter((c) => c === call).length >= count,
      () => `no ${call} yet`,
    ),
    Effect.retry(Schedule.spaced("5 millis")),
    Effect.timeout("5 seconds"),
  )

/**
 * Every call git was asked for once the update has ended, and the failure the bar then
 * holds, after `fetches` fetches. The update reads the status under the permit every write takes, so a push asked
 * for after that read runs once the update is done — and records itself last.
 */
const settledAfter = (calls: Ref.Ref<readonly string[]>, fetches = 1) =>
  Effect.gen(function* () {
    const git = yield* HostGit
    // Each fetch reads the status once it lands, before the update's own read.
    yield* recorded(calls, "status", fetches + 1)
    yield* git.push
    const all = yield* Ref.get(calls)
    return { calls: all, failure: (yield* git.status).failure }
  })

/** `body` against a `HostGit` over `checkout`, handed the calls it records. */
const onCheckout = <A, E>(
  checkout: Checkout,
  body: (calls: Ref.Ref<readonly string[]>) => Effect.Effect<A, E, HostGit>,
) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<readonly string[]>([])
    return yield* body(calls).pipe(
      Effect.provide(HostGitLayer.pipe(Layer.provide(recordingVcs(checkout, calls)))),
    )
  }).pipe(Effect.scoped, Effect.runPromise)

/** The update after a merge into `main` against `checkout`, to its end. */
const afterMergeOn = (checkout: Checkout) =>
  onCheckout(checkout, (calls) =>
    Effect.gen(function* () {
      yield* (yield* HostGit).afterMerge("main")
      return yield* settledAfter(calls)
    }),
  )

const BEHIND = { name: "origin/main", ahead: 0, behind: 2 }
const DIVERGED = { name: "origin/main", ahead: 1, behind: 2 }

describe("the update after a merge", () => {
  it("fast-forwards a clean checkout on the base that is only behind", async () => {
    expect(await afterMergeOn({ upstream: BEHIND })).toStrictEqual({
      calls: ["fetch", "status", "status", "pull", "push"],
      failure: undefined,
    })
  })

  it("reconciles a clean checkout on the base that has diverged", async () => {
    expect(await afterMergeOn({ upstream: DIVERGED })).toStrictEqual({
      calls: ["fetch", "status", "status", "reconcile", "push"],
      failure: undefined,
    })
  })

  it("leaves a merge that would conflict to the person, recording no failure", async () => {
    const answers = SyncRefusal.Conflicted({
      branch: BranchName.make("main"),
      upstream: "origin/main",
      files: ["README.md"],
    })
    expect(await afterMergeOn({ upstream: DIVERGED, answers })).toStrictEqual({
      calls: ["fetch", "status", "status", "reconcile", "push"],
      failure: undefined,
    })
  })

  it("leaves a dirty tree to the person, and never stashes it", async () => {
    const answers = SyncRefusal.Dirty({ files: ["notes.md"] })
    expect(await afterMergeOn({ upstream: BEHIND, answers })).toStrictEqual({
      calls: ["fetch", "status", "status", "pull", "push"],
      failure: undefined,
    })
  })

  it("only fetches where the checkout tracks another branch", async () => {
    const upstream = { name: "origin/feature", ahead: 0, behind: 2 }
    expect(await afterMergeOn({ upstream })).toStrictEqual({
      calls: ["fetch", "status", "status", "push"],
      failure: undefined,
    })
  })

  it("records git's failure on the bar, as a press's is", async () => {
    const { failure } = await afterMergeOn({ upstream: BEHIND, answers: "fails" })
    expect(failure).toMatchObject({ action: "pull", message: "pull: index.lock exists" })
  })

  it("waits out a fetch already running and reads one that began after the merge", async () => {
    const firstFetch = await Effect.runPromise(Deferred.make<void>())
    const after = await onCheckout({ upstream: BEHIND, firstFetch }, (calls) =>
      Effect.gen(function* () {
        const git = yield* HostGit
        // A poll's fetch, already running when the merge lands.
        yield* Effect.fork(git.fetch)
        yield* recorded(calls, "fetch")
        yield* git.afterMerge("main")
        expect(yield* Ref.get(calls)).toStrictEqual(["fetch"])
        yield* Deferred.succeed(firstFetch, undefined)
        return yield* settledAfter(calls, 2)
      }),
    )
    expect(after).toStrictEqual({
      calls: ["fetch", "status", "fetch", "status", "status", "pull", "push"],
      failure: undefined,
    })
  })

  // Both wake from the one fetch, and whichever takes the permit first runs to its end
  // before the other touches the checkout — so the update never reads the tree the stash
  // left clean for the moment.
  it("takes turns with a stash press both released by one fetch", async () => {
    const firstFetch = await Effect.runPromise(Deferred.make<void>())
    const after = await onCheckout({ upstream: BEHIND, firstFetch }, (calls) =>
      Effect.gen(function* () {
        const git = yield* HostGit
        yield* git.afterMerge("main")
        yield* recorded(calls, "fetch")
        const press = yield* Effect.fork(git.pull({ stash: true }))
        // Long enough for the press to be waiting on the fetch the update started.
        yield* Effect.sleep("20 millis")
        yield* Deferred.succeed(firstFetch, undefined)
        yield* Fiber.join(press)
        return yield* settledAfter(calls)
      }),
    )
    expect([
      ["fetch", "status", "stash", "restore", "status", "pull", "push"],
      ["fetch", "status", "status", "pull", "stash", "restore", "push"],
    ]).toContainEqual(after.calls)
  })
})

/**
 * A screen's first read of the bar against `checkout`, which finds no fetch yet and starts
 * one, then every call git was asked for once the update after it has ended, and the bar
 * then. The update reads `origin/HEAD` and, where it names a branch, the status under the
 * permit every write takes — so the push asked for after the last of those runs once the
 * update is done, and records itself last.
 */
const autoOn = (checkout: Checkout) =>
  onCheckout(checkout, (calls) =>
    Effect.gen(function* () {
      const git = yield* HostGit
      yield* git.status
      yield* recorded(calls, "default")
      if (checkout.base !== undefined) yield* recorded(calls, "status", 3)
      yield* git.push
      return { calls: yield* Ref.get(calls), view: yield* git.status }
    }),
  )

const ON_MAIN = { base: "main" }

describe("the fast-forward after the automatic fetch", () => {
  it("pulls a clean checkout on the default branch that is only behind, and says so", async () => {
    const { calls, view } = await autoOn({ ...ON_MAIN, upstream: BEHIND })
    expect(calls).toStrictEqual(["status", "fetch", "status", "default", "status", "pull", "push"])
    expect(view.pulled).toMatchObject({ upstream: "origin/main", commits: 2 })
    expect(view.failure).toBeUndefined()
  })

  it("leaves a diverged branch to the person, and never reconciles it", async () => {
    const { calls, view } = await autoOn({ ...ON_MAIN, upstream: DIVERGED })
    expect(calls).toStrictEqual(["status", "fetch", "status", "default", "status", "push"])
    expect(view.pulled).toBeUndefined()
  })

  // The dirty tree is the pull's own refusal, so the pull is asked and answers it.
  it("pulls nothing over a dirty tree, and neither stashes nor says it pulled", async () => {
    const answers = SyncRefusal.Dirty({ files: ["notes.md"] })
    const { calls, view } = await autoOn({ ...ON_MAIN, upstream: BEHIND, answers })
    expect(calls).toStrictEqual(["status", "fetch", "status", "default", "status", "pull", "push"])
    expect(view.pulled).toBeUndefined()
    expect(view.failure).toBeUndefined()
  })

  it("pulls nothing on a branch that is not the default", async () => {
    const upstream = { name: "origin/feature", ahead: 0, behind: 2 }
    const head = HostHead.Branch({ name: BranchName.make("feature") })
    const { calls, view } = await autoOn({ ...ON_MAIN, upstream, head })
    expect(calls).toStrictEqual(["status", "fetch", "status", "default", "status", "push"])
    expect(view.pulled).toBeUndefined()
  })

  it("pulls nothing on a detached HEAD", async () => {
    const head = HostHead.Detached({ sha: CommitSha.make("abc1234") })
    const { calls, view } = await autoOn({ ...ON_MAIN, upstream: BEHIND, head })
    expect(calls).toStrictEqual(["status", "fetch", "status", "default", "status", "push"])
    expect(view.pulled).toBeUndefined()
  })

  it("pulls nothing where origin/HEAD is unset", async () => {
    const { calls, view } = await autoOn({ upstream: BEHIND })
    expect(calls).toStrictEqual(["status", "fetch", "status", "default", "push"])
    expect(view.pulled).toBeUndefined()
  })

  it("records git's failure on the bar as a pull's", async () => {
    const { view } = await autoOn({ ...ON_MAIN, upstream: BEHIND, answers: "fails" })
    expect(view.failure).toMatchObject({ action: "pull", message: "pull: index.lock exists" })
    expect(view.pulled).toBeUndefined()
  })

  it("is not made after a fetch a person pressed", async () => {
    const asked = await onCheckout({ ...ON_MAIN, upstream: BEHIND }, (calls) =>
      Effect.gen(function* () {
        const git = yield* HostGit
        yield* git.fetch
        yield* git.push
        return yield* Ref.get(calls)
      }),
    )
    expect(asked).toStrictEqual(["fetch", "status", "push"])
  })
})

/**
 * A checkout on `main`, behind `origin/main`, whose `origin/HEAD` is unset until the repair
 * sets it — or fails, where `repair` says so. Records every call as `recordingVcs` does,
 * the repair as `set-head`.
 */
const unsetHeadVcs = (repair: "sets" | "fails", calls: Ref.Ref<readonly string[]>) => {
  const record = (call: string) => Ref.update(calls, (all) => [...all, call])
  return Layer.effect(
    Vcs,
    Effect.gen(function* () {
      const none = yield* Vcs
      const named = yield* Ref.make<BranchName | undefined>(undefined)
      return {
        ...none,
        hostStatus: () =>
          Effect.zipRight(
            record("status"),
            Effect.map(Ref.get(named), (base): HostStatus => ({
              head: HostHead.Branch({ name: BranchName.make("main") }),
              origin: true,
              upstream: BEHIND,
              ...(base === undefined ? { originHead: "unset" } : {}),
            })),
          ),
        fetch: () => Effect.as(record("fetch"), undefined),
        defaultBranch: () => Effect.zipRight(record("default"), Ref.get(named)),
        repairDefaultBranch: () =>
          Effect.zipRight(
            record("set-head"),
            repair === "sets"
              ? Effect.as(Ref.set(named, BranchName.make("main")), BranchName.make("main"))
              : Effect.fail(
                  new GitFailed({ op: "set origin's default branch", reason: "no answer" }),
                ),
          ),
        pull: () => Effect.as(record("pull"), undefined),
        push: () => Effect.as(record("push"), undefined),
      }
    }),
  ).pipe(Layer.provide(NoVcsLayer))
}

const onUnsetHead = <A, E>(
  repair: "sets" | "fails",
  body: (calls: Ref.Ref<readonly string[]>) => Effect.Effect<A, E, HostGit>,
) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<readonly string[]>([])
    return yield* body(calls).pipe(
      Effect.provide(HostGitLayer.pipe(Layer.provide(unsetHeadVcs(repair, calls)))),
    )
  }).pipe(Effect.scoped, Effect.runPromise)

describe("an unset origin/HEAD", () => {
  it("is set by the automatic fetch, which then pulls onto the branch it names", async () => {
    const { calls, view } = await onUnsetHead("sets", (asked) =>
      Effect.gen(function* () {
        const git = yield* HostGit
        yield* git.status
        yield* recorded(asked, "pull")
        yield* git.push
        return { calls: yield* Ref.get(asked), view: yield* git.status }
      }),
    )
    expect(calls).toStrictEqual([
      "status",
      "fetch",
      "status",
      "set-head",
      "default",
      "status",
      "pull",
      "push",
    ])
    expect(view.status.originHead).toBeUndefined()
    expect(view.failure).toBeUndefined()
  })

  it("is the bar's set-head failure where the automatic repair fails, and pulls nothing", async () => {
    const { calls, view } = await onUnsetHead("fails", (asked) =>
      Effect.gen(function* () {
        const git = yield* HostGit
        yield* git.status
        yield* recorded(asked, "default")
        yield* git.push
        return { calls: yield* Ref.get(asked), view: yield* git.status }
      }),
    )
    expect(calls).toStrictEqual(["status", "fetch", "status", "set-head", "default", "push"])
    expect(view.status.originHead).toBe("unset")
    expect(view.failure).toMatchObject({
      action: "set-head",
      message: "set origin's default branch: no answer",
    })
  })

  it("answers the branch a press set it to", async () => {
    const pressed = await onUnsetHead("sets", () => Effect.flatMap(HostGit, (git) => git.setHead))
    expect(pressed).toStrictEqual({ named: "main" })
  })

  it("keeps a failed press as the bar's set-head failure, and answers nothing", async () => {
    const { pressed, view } = await onUnsetHead("fails", () =>
      Effect.gen(function* () {
        const git = yield* HostGit
        return { pressed: yield* git.setHead, view: yield* git.status }
      }),
    )
    expect(pressed).toStrictEqual({})
    expect(view.failure).toMatchObject({
      action: "set-head",
      message: "set origin's default branch: no answer",
    })
  })
})

/** Wait until nothing of `HostGit`'s own is going. */
const quiet = Effect.flatMap(HostGit, (git) => git.busy).pipe(
  Effect.repeat({ until: (busy) => !busy, schedule: Schedule.spaced("1 millis") }),
  Effect.timeout("5 seconds"),
)

describe("whether anything of its own is going", () => {
  it("says so while a press waits on a fetch, after its caller has gone, until it has ended", async () => {
    const firstFetch = await Effect.runPromise(Deferred.make<void>())
    const calls = await onCheckout({ upstream: BEHIND, firstFetch }, (made) =>
      Effect.gen(function* () {
        const git = yield* HostGit
        expect(yield* git.busy).toBe(false)
        const press = yield* Effect.fork(git.pull({ stash: false }))
        yield* recorded(made, "fetch")
        yield* Fiber.interrupt(press)
        expect(yield* git.busy).toBe(true)
        yield* Deferred.succeed(firstFetch, undefined)
        yield* quiet
        return yield* Ref.get(made)
      }),
    )
    // Quiet only once the press that waited has pulled.
    expect(calls.at(-1)).toBe("pull")
  })

  it("says so for the update after a merge from the moment it is asked for, and for a poll's fetch", async () => {
    const firstFetch = await Effect.runPromise(Deferred.make<void>())
    const calls = await onCheckout({ upstream: BEHIND, firstFetch, base: "main" }, (made) =>
      Effect.gen(function* () {
        const git = yield* HostGit
        yield* git.status
        expect(yield* git.busy).toBe(true)
        yield* git.afterMerge("main")
        yield* Deferred.succeed(firstFetch, undefined)
        yield* quiet
        return yield* Ref.get(made)
      }),
    )
    // The poll's own update and the merge's, after a fetch each.
    expect(calls.filter((call) => call === "fetch")).toHaveLength(2)
    expect(calls.filter((call) => call === "pull")).toHaveLength(2)
  })

  it("says so for an update after a merge before its fiber has run", async () => {
    const busy = await onCheckout({ upstream: BEHIND }, () =>
      Effect.flatMap(HostGit, (git) => Effect.zipRight(git.afterMerge("main"), git.busy)),
    )
    expect(busy).toBe(true)
  })
})
