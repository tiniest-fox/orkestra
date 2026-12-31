// The host's update of the project's checkout, run once per boot after the engine has begun to
// answer, and what follows it: the cache checkout brought up to `origin`, and `.orkestra/` read
// again. The hold on agent work ends with the three — see `BootHold`.
//
// **One limit over all three, and neither a failure nor the limit ends the engine**: agent work
// then starts on the files on disk, and one line in the log says why.
//
// **Nothing here waits for interrupted work to unwind.** An update that ignores interruption
// would otherwise keep the hold, or the engine's shutdown, for as long as it liked. So the work
// runs on a daemon of its own, and what waits for it can stop waiting.

import { Cause, Clock, Effect, Exit, Fiber, Option, Ref } from "effect"
import { Vcs } from "../vcs/ports/vcs.js"
import { BootHold } from "../workflow/ports/boot-hold.js"
import { ProjectFiles } from "../workflow/ports/project-files.js"
import { asEngineAction } from "./engine-actions.js"

/** How long agent work is held at most, from the start of the update. */
const LIMIT = "60 seconds"

/** How long shutdown waits for interrupted work: past the grace a killed `git` is given. */
const UNWIND = "3 seconds"

const ON_DISK = "agent work starts on the files on disk"

const reasonOf = (cause: Cause.Cause<unknown>): string => {
  const thrown = Cause.squash(cause)
  return thrown instanceof Error ? thrown.message : String(thrown)
}

/**
 * The update, the fetch and the read in turn, each run whatever became of the one before.
 * `at` names the one running. Answers whether all three succeeded.
 */
const steps = (update: Effect.Effect<void, Error>, at: Ref.Ref<string>) =>
  Effect.gen(function* () {
    const vcs = yield* Vcs
    const files = yield* ProjectFiles
    const all: readonly (readonly [string, Effect.Effect<void, Error>])[] = [
      ["the host's update", update],
      ["the fetch of the cache checkout", vcs.levelCache()],
      ["the read of .orkestra/", files.renew],
    ]
    let succeeded = true
    for (const [name, step] of all) {
      yield* Ref.set(at, name)
      const exit = yield* Effect.exit(step)
      if (Exit.isSuccess(exit)) continue
      succeeded = false
      yield* Effect.logWarning(`${name} failed: ${reasonOf(exit.cause)} — ${ON_DISK}`)
    }
    return succeeded
  })

/**
 * Start the update in the engine's scope and return at once. The hold ends when the update,
 * the fetch and the read are over, or at `LIMIT`, whichever is first.
 *
 * An engine action until the work has truly ended, so the rest report reads awake for as long
 * as an update that ignored its interruption goes on.
 */
export const startBootUpdate = (update: Effect.Effect<void, Error>) =>
  Effect.gen(function* () {
    const hold = yield* BootHold
    const at = yield* Ref.make("")
    const from = yield* Clock.currentTimeMillis
    const work = yield* Effect.acquireRelease(
      Effect.forkDaemon(Effect.interruptible(asEngineAction(steps(update, at)))),
      // On a fiber of its own: this one is already interrupted at a shutdown, and could
      // time nothing out.
      (fiber) =>
        Effect.zipRight(
          Fiber.interruptFork(fiber),
          Effect.flatMap(
            Effect.forkDaemon(
              Effect.interruptible(Effect.timeoutOption(Fiber.await(fiber), UNWIND)),
            ),
            Fiber.await,
          ),
        ),
    )
    const watch = Effect.gen(function* () {
      const ended = yield* Effect.timeoutOption(Fiber.await(work), LIMIT)
      if (Option.isNone(ended)) {
        yield* Fiber.interruptFork(work)
        return yield* Effect.logWarning(
          `${yield* Ref.get(at)} was still running after 60 s and is interrupted — ${ON_DISK}`,
        )
      }
      if (Exit.isSuccess(ended.value) && ended.value.value) {
        const seconds = ((yield* Clock.currentTimeMillis) - from) / 1000
        yield* Effect.logInfo(`the host's update finished in ${seconds.toFixed(1)}s`)
      }
    })
    yield* Effect.forkScoped(Effect.interruptible(Effect.ensuring(watch, hold.release)))
  })
